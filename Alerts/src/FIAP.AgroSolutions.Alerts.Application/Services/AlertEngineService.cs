using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using System.Globalization;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;
using System.Diagnostics;

namespace FIAP.AgroSolutions.Alerts.Application.Services;

/// <summary>
/// Motor de alertas. A cada leitura: guarda no histórico, atualiza o resumo do talhão
/// (FieldState) e avalia as regras habilitadas, abrindo e fechando alertas.
///
/// Todo o tempo das regras é o da medição; o motor não usa o relógio do servidor.
/// Ele só roda quando chega leitura, então falta de dados não abre nem fecha nada aqui:
/// o sensor sem leituras é assunto do <see cref="SilentSensorService"/>.
/// </summary>
public class AlertEngineService
{
    /// <summary>Um intervalo maior que este entre leituras interrompe a continuidade dos dados.</summary>
    private static readonly TimeSpan MaxGap = TimeSpan.FromHours(6);

    private readonly IFieldStateRepository _states;
    private readonly IAlertRepository _alerts;
    private readonly IAlertRuleRepository _rules;
    private readonly IReadingsQuery _readings;
    private readonly IUnitOfWork _uow;

    public AlertEngineService(IFieldStateRepository states, IAlertRepository alerts, IAlertRuleRepository rules, IReadingsQuery readings, IUnitOfWork uow)
    {
        _states = states;
        _alerts = alerts;
        _rules = rules;
        _readings = readings;
        _uow = uow;
    }

    public async Task ProcessAsync(SensorReadingReceivedEvent evt, CancellationToken ct)
    {
        // A fila pode entregar a mesma leitura mais de uma vez. Como tudo é salvo em um único
        // commit, uma leitura que já existe foi processada por completo.
        if (await _readings.ExistsAsync(evt.ReadingId, ct))
        {
            return;
        }

        var measuredAtUtc = EnsureUtc(evt.MeasuredAtUtc);
        var receivedAtUtc = EnsureUtc(evt.ReceivedAtUtc);

        await _readings.AddAsync(new SensorReading
        {
            Id = evt.ReadingId,
            FieldId = evt.FieldId,
            SoilMoisturePercent = evt.SoilMoisturePercent,
            TemperatureC = evt.TemperatureC,
            RainMm = evt.RainMm,
            MeasuredAtUtc = measuredAtUtc,
            ReceivedAtUtc = receivedAtUtc
        }, ct);

        // O que foi decidido nesta tentativa; só vai para o trace depois de salvo.
        var decisions = new List<Decision>();

        var state = await _states.GetAsync(evt.FieldId, ct)
            ?? new FieldState { FieldId = evt.FieldId };

        if (state.LastReadingAtUtc is null || receivedAtUtc > state.LastReadingAtUtc)
        {
            state.LastReadingAtUtc = receivedAtUtc;
        }

        // Uma leitura atrasada entra só no histórico: as regras não voltam no tempo.
        if (state.LastMeasuredAtUtc is null || measuredAtUtc >= state.LastMeasuredAtUtc)
        {
            if (state.LastMeasuredAtUtc is null || measuredAtUtc - state.LastMeasuredAtUtc > MaxGap)
            {
                state.ContinuousSinceUtc = measuredAtUtc;
            }

            state.LastMeasuredAtUtc = measuredAtUtc;
            state.LastSoilMoisturePercent = evt.SoilMoisturePercent;
            state.LastTemperatureC = evt.TemperatureC;
            state.LastRainMm = evt.RainMm;
            state.UpdatedAtUtc = receivedAtUtc;

            // A regra de falta de leituras não é avaliada aqui e não ganha RuleState.
            var rules = (await _rules.GetEnabledAsync(ct)).Where(r => r.Kind != RuleKind.Silence).ToList();
            // Lida a cada leitura: uma troca de cultura vale já na próxima.
            var crop = rules.Any(r => r.Type == AlertType.Drought)
                ? await _states.GetCropAsync(evt.FieldId, ct)
                : null;

            foreach (var rule in rules)
            {
                await ApplyRuleAsync(rule, state, evt, measuredAtUtc, crop, decisions, ct);
            }
        }

        await _states.UpsertAsync(state, ct);
        await _uow.SaveChangesAsync(ct);

        decisions.ForEach(d => Trace(d, evt.FieldId));
    }

    private async Task ApplyRuleAsync(AlertRule rule, FieldState state, SensorReadingReceivedEvent evt, DateTime measuredAtUtc, string? crop, List<Decision> decisions, CancellationToken ct)
    {
        var ruleState = GetOrCreateRuleState(state, rule.RuleKey);
        ruleState.UpdatedAtUtc = measuredAtUtc;

        var value = GetMetricValue(rule.Metric, evt);
        var limit = CropDroughtLimits.LimitFor(rule, crop);

        // true: dispara; false: a condição acabou; null: ainda não dá para concluir.
        bool? met;
        switch (rule.Kind)
        {
            case RuleKind.ThresholdInstantCooldown:
                met = Compare(value, rule.Operator, limit);
                break;

            case RuleKind.ThresholdDuration:
            case RuleKind.DualMetricDuration:
                met = EvaluateDuration(rule, limit, ruleState, state.ContinuousSinceUtc, evt, measuredAtUtc);
                break;

            case RuleKind.WindowSumThreshold when rule.DurationMinutes > 0:
                var from = measuredAtUtc - TimeSpan.FromMinutes(rule.DurationMinutes.Value);
                // A leitura atual ainda não foi salva, então a consulta não a inclui.
                value = evt.RainMm + await _readings.SumRainAsync(state.FieldId, from, measuredAtUtc, ct);
                met = EvaluateTotal(rule, limit, value, state.ContinuousSinceUtc, from);
                break;

            default:
                return;
        }

        if (met == true)
        {
            await FireAsync(rule, ruleState, state.FieldId, measuredAtUtc, () => RenderMessage(rule, limit, crop, evt, measuredAtUtc, value),
                Values(rule, limit, crop, evt, value), decisions, ct);
        }
        else if (met == false)
        {
            await CloseAsync(rule, ruleState, state.FieldId, measuredAtUtc, decisions, ct);
        }
    }

    /// <summary>
    /// Um total acima do limite vale mesmo com falhas; abaixo, só com a janela inteira de dados.
    /// Nulo quando ainda não dá para concluir.
    /// </summary>
    internal static bool? EvaluateTotal(AlertRule rule, decimal limit, decimal total, DateTime? continuousSinceUtc, DateTime from)
    {
        var met = Compare(total, rule.Operator, limit);
        var lowerLimit = rule.Operator is ComparisonOp.GreaterThan or ComparisonOp.GreaterOrEqual;
        var aboveLimit = met == lowerLimit;
        return aboveLimit || continuousSinceUtc <= from ? met : null;
    }

    /// <summary>Depois de o usuário resolver o alerta, tempo desde o último disparo até a regra abrir outro.</summary>
    internal static TimeSpan RepeatInterval(AlertRule rule) =>
        TimeSpan.FromMinutes(rule.CooldownMinutes ?? rule.DurationMinutes ?? 0);

    private sealed record Decision(string Name, string RuleKey);

    /// <summary>A condição precisa se manter pela duração da regra, sem falhas nos dados.</summary>
    private static bool? EvaluateDuration(AlertRule rule, decimal limit, RuleState ruleState, DateTime? continuousSinceUtc, SensorReadingReceivedEvent evt, DateTime measuredAtUtc)
    {
        if (rule.DurationMinutes is null or <= 0)
        {
            return null;
        }

        var value = GetMetricValue(rule.Metric, evt);
        var met = Compare(value, rule.Operator, limit);
        var secondInRange = true;

        if (rule.Kind == RuleKind.DualMetricDuration)
        {
            if (rule.SecondaryMetric is null)
            {
                return null;
            }

            var second = GetMetricValue(rule.SecondaryMetric.Value, evt);
            secondInRange = second >= (rule.SecondaryMinValue ?? decimal.MinValue)
                && second <= (rule.SecondaryMaxValue ?? decimal.MaxValue);
            met = met && secondInRange;
        }

        if (!met)
        {
            // Dentro da folga, um alerta ativo nem fecha nem dispara de novo.
            if (ruleState.AlertActive && secondInRange && IsWithinMargin(rule, value, limit))
            {
                return null;
            }

            ruleState.WindowStartUtc = null;
            return false;
        }

        if (ruleState.WindowStartUtc is null || ruleState.WindowStartUtc < continuousSinceUtc)
        {
            ruleState.WindowStartUtc = measuredAtUtc;
        }

        return measuredAtUtc - ruleState.WindowStartUtc >= TimeSpan.FromMinutes(rule.DurationMinutes.Value) ? true : null;
    }

    /// <summary>O valor ainda vale para o limite afrouxado pela folga da regra.</summary>
    private static bool IsWithinMargin(AlertRule rule, decimal value, decimal limit)
    {
        if (rule.ClearMargin is not > 0)
        {
            return false;
        }

        var upperLimit = rule.Operator is ComparisonOp.LessThan or ComparisonOp.LessOrEqual;
        var relaxed = upperLimit ? limit + rule.ClearMargin.Value : limit - rule.ClearMargin.Value;
        return Compare(value, rule.Operator, relaxed);
    }

    /// <summary>Abre o alerta da regra, se ela não tiver um aberto.</summary>
    private async Task FireAsync(AlertRule rule, RuleState ruleState, Guid fieldId, DateTime measuredAtUtc, Func<string> message, AlertValues values, List<Decision> decisions, CancellationToken ct)
    {
        ruleState.LastMetAtUtc = measuredAtUtc;

        if (await _alerts.GetActiveByRuleAsync(fieldId, rule.RuleKey, ct) is not null)
        {
            ruleState.AlertActive = true;
            return;
        }

        // AlertActive sem alerta aberto: o usuário resolveu e a condição continua.
        if (ruleState.AlertActive && measuredAtUtc - ruleState.LastTriggeredAtUtc < RepeatInterval(rule))
        {
            return;
        }

        await _alerts.AddAsync(new Alert
        {
            FieldId = fieldId,
            RuleKey = rule.RuleKey,
            Type = rule.Type,
            Severity = rule.Severity,
            Message = message(),
            Values = values,
            TriggeredAtUtc = measuredAtUtc
        }, ct);

        ruleState.AlertActive = true;
        ruleState.LastTriggeredAtUtc = measuredAtUtc;
        decisions.Add(new("alert opened", rule.RuleKey));
    }

    /// <summary>
    /// Fecha o alerta quando a condição acaba. Regras com cooldown (eventos de chuva)
    /// só fecham depois que esse tempo passa desde a última vez em que valeram.
    /// </summary>
    private async Task CloseAsync(AlertRule rule, RuleState ruleState, Guid fieldId, DateTime measuredAtUtc, List<Decision> decisions, CancellationToken ct)
    {
        if (!ruleState.AlertActive || measuredAtUtc - ruleState.LastMetAtUtc < TimeSpan.FromMinutes(rule.CooldownMinutes ?? 0))
        {
            return;
        }

        ruleState.AlertActive = false;

        var alert = await _alerts.GetActiveByRuleAsync(fieldId, rule.RuleKey, ct);
        if (alert is not null)
        {
            alert.ResolvedAtUtc = measuredAtUtc;
            decisions.Add(new("alert closed", rule.RuleKey));
        }
    }

    /// <summary>Marca no trace da leitura o que o motor decidiu.</summary>
    private static void Trace(Decision decision, Guid fieldId) =>
        Activity.Current?.AddEvent(new ActivityEvent(decision.Name, tags: new ActivityTagsCollection
        {
            ["alert.rule_key"] = decision.RuleKey,
            ["field.id"] = fieldId.ToString()
        }));

    /// <summary>
    /// Cria ou reaproveita a "memória" da regra para esse talhão.
    /// Chave real: (FieldId + RuleKey).
    /// </summary>
    private static RuleState GetOrCreateRuleState(FieldState state, string ruleKey)
    {
        var rs = state.Rules.FirstOrDefault(x => x.RuleKey == ruleKey);
        if (rs is not null)
        {
            return rs;
        }

        rs = new RuleState
        {
            FieldId = state.FieldId,
            RuleKey = ruleKey
        };

        state.Rules.Add(rs);
        return rs;
    }

    private static decimal GetMetricValue(SensorMetric metric, SensorReadingReceivedEvent evt) =>
        metric switch
        {
            SensorMetric.SoilMoisturePercent => evt.SoilMoisturePercent,
            SensorMetric.TemperatureC => evt.TemperatureC,
            SensorMetric.RainMm => evt.RainMm,
            _ => 0m
        };

    private static bool Compare(decimal left, ComparisonOp op, decimal right) =>
        op switch
        {
            ComparisonOp.LessThan => left < right,
            ComparisonOp.LessOrEqual => left <= right,
            ComparisonOp.GreaterThan => left > right,
            ComparisonOp.GreaterOrEqual => left >= right,
            _ => false
        };

    /// <summary>
    /// Monta a mensagem do alerta substituindo placeholders:
    /// {threshold}, {hours}, {minutes}, {value}, {secondary}, {limitOrigin}, {measuredAt}.
    /// </summary>
    private static string RenderMessage(AlertRule rule, decimal limit, string? crop, SensorReadingReceivedEvent evt, DateTime measuredAtUtc, decimal metricValue)
    {
        var limitOrigin = CropDroughtLimits.For(crop) is null ? "Limite geral." : $"Limite para {crop!.Trim()}.";
        var secondary = rule.SecondaryMetric is { } metric ? GetMetricValue(metric, evt) : (decimal?)null;

        return (rule.MessageTemplate ?? string.Empty)
            .Replace("{threshold}", Number(limit))
            .Replace("{hours}", Number((rule.DurationMinutes ?? 0) / 60m))
            .Replace("{minutes}", (rule.DurationMinutes ?? 0).ToString())
            .Replace("{value}", Number(metricValue))
            .Replace("{secondary}", secondary is { } second ? Number(second) : null)
            .Replace("{limitOrigin}", limitOrigin)
            .Replace("{measuredAt}", measuredAtUtc.ToString("O"));
    }

    /// <summary>Os mesmos números da mensagem, para quem monta o texto em outro idioma.</summary>
    private static AlertValues Values(AlertRule rule, decimal limit, string? crop, SensorReadingReceivedEvent evt, decimal metricValue)
    {
        var second = rule.Kind == RuleKind.DualMetricDuration ? rule.SecondaryMetric : null;

        return new AlertValues(
            limit,
            metricValue,
            rule.Kind == RuleKind.ThresholdInstantCooldown ? null : rule.DurationMinutes,
            second is { } metric ? GetMetricValue(metric, evt) : null,
            second is null ? null : rule.SecondaryMinValue,
            second is null ? null : rule.SecondaryMaxValue,
            rule.Type == AlertType.Drought && CropDroughtLimits.For(crop) is not null ? crop!.Trim() : null);
    }

    // A mensagem é em português, seja qual for o idioma do servidor.
    internal static string Number(decimal value) => value.ToString("0.##", DecimalComma);

    private static readonly NumberFormatInfo DecimalComma = new() { NumberDecimalSeparator = "," };

    private static DateTime EnsureUtc(DateTime dt) =>
        dt.Kind == DateTimeKind.Utc ? dt : DateTime.SpecifyKind(dt, DateTimeKind.Utc);
}