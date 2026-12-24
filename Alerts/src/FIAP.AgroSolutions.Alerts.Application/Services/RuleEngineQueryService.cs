using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Alerts.Domain.Enums;

public class RuleEngineQueryService
{
    private readonly IAlertRuleRepository _rules;
    private readonly IFieldStateRepository _states;

    private readonly IAlertRepository _alerts;
    private readonly IReadingsQuery _readings;

    public RuleEngineQueryService(IAlertRuleRepository rules, IFieldStateRepository states, IAlertRepository alerts, IReadingsQuery readings)
    {
        _rules = rules;
        _states = states;
        _alerts = alerts;
        _readings = readings;
    }

    public async Task<List<RuleEngineRuleResponse>> GetRulesAsync(CancellationToken ct)
    {
        var rules = await _rules.GetEnabledAsync(ct);

        return rules.Select(r => new RuleEngineRuleResponse(
            r.Id,
            r.RuleKey,
            r.Name,
            r.Kind.ToString(),
            r.Metric.ToString(),
            r.Operator.ToString(),
            r.ThresholdValue,
            r.DurationMinutes,
            r.CooldownMinutes,
            r.IsEnabled,
            r.Type.ToString(),
            r.Severity.ToString(),
            r.SecondaryMetric?.ToString(),
            r.SecondaryMinValue,
            r.SecondaryMaxValue,
            r.ClearMargin
        )).ToList();
    }

    public async Task<List<RuleStateResponse>> GetFieldStateAsync(Guid fieldId, CancellationToken ct)
    {
        var state = await _states.GetAsync(fieldId, ct);
        if (state is null)
        {
            return [];
        }

        var rules = await _rules.GetEnabledAsync(ct);
        // Os tempos das regras são contados pela medição mais recente, não pelo relógio.
        var now = state.LastMeasuredAtUtc;

        var open = (await _alerts.GetActiveByFieldAsync(fieldId, ct)).Select(a => a.RuleKey).ToHashSet();

        var result = new List<RuleStateResponse>();
        foreach (var rs in state.Rules)
        {
            var rule = rules.FirstOrDefault(r => r.RuleKey == rs.RuleKey);

            double? minutesInCondition = (now - rs.WindowStartUtc)?.TotalMinutes;

            // Só há espera com contagem depois de o usuário resolver o alerta e a condição não ter
            // acabado. Com o alerta aberto, a regra não abre outro, mas não há prazo para isso mudar.
            double? cooldownRemaining = null;
            if (rule is not null && rs.AlertActive && !open.Contains(rs.RuleKey))
            {
                var remaining = AlertEngineService.RepeatInterval(rule) - (now - rs.LastTriggeredAtUtc);
                if (remaining > TimeSpan.Zero)
                {
                    cooldownRemaining = remaining.Value.TotalMinutes;
                }
            }

            // Só as regras de total ficam sem conclusão por falta de dados; nas de duração,
            // a espera aparece em MinutesInCondition.
            var insufficientData = false;
            if (rule is { Kind: RuleKind.WindowSumThreshold, DurationMinutes: > 0 } && now is { } latest)
            {
                var from = latest - TimeSpan.FromMinutes(rule.DurationMinutes.Value);
                var total = await _readings.SumRainAsync(fieldId, from, latest, ct);
                insufficientData = AlertEngineService.EvaluateTotal(rule, rule.ThresholdValue, total, state.ContinuousSinceUtc, from) is null;
            }

            result.Add(new RuleStateResponse(
                rs.RuleKey,
                rule?.Name ?? rs.RuleKey,
                rs.AlertActive,
                rs.WindowStartUtc,
                rs.LastTriggeredAtUtc,
                rs.UpdatedAtUtc,
                minutesInCondition,
                cooldownRemaining,
                insufficientData
            ));
        }

        // A regra de falta de leituras não tem RuleState: o que vale é haver alerta deste silêncio.
        if (rules.FirstOrDefault(r => r.Kind == RuleKind.Silence) is { } silence && state.LastReadingAtUtc is { } last)
        {
            var since = last.AddHours((double)silence.ThresholdValue);
            var active = (await _alerts.GetByFieldAsync(fieldId, ct))
                .Any(a => a.RuleKey == silence.RuleKey && a.TriggeredAtUtc >= since);

            result.Add(new RuleStateResponse(silence.RuleKey, silence.Name, active, null, null,
                state.UpdatedAtUtc, null, null, false));
        }

        return result;
    }

    public async Task<CropDroughtLimitsResponse> GetCropLimitsAsync(CancellationToken ct)
    {
        var droughtRule = (await _rules.GetEnabledAsync(ct)).FirstOrDefault(r => r.Type == AlertType.Drought);

        return new CropDroughtLimitsResponse(
            droughtRule?.ThresholdValue,
            CropDroughtLimits.Crops.Select(c => new CropDroughtLimitResponse(c.Name, c.LimitPercent)).ToList()
        );
    }
}