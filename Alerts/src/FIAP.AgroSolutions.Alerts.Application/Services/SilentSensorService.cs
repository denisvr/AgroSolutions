using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;

namespace FIAP.AgroSolutions.Alerts.Application.Services;

/// <summary>
/// Abre um alerta quando um talhão que já enviou leituras fica sem enviar pelo tempo da regra,
/// e o fecha quando as leituras voltam.
///
/// É o único que usa o relógio do servidor, porque o silêncio não tem hora de medição. Vale a hora
/// em que a leitura foi recebida: uma leitura atrasada também prova que o sensor está vivo.
/// </summary>
public class SilentSensorService(IFieldStateRepository states, IAlertRepository alerts, IAlertRuleRepository rules, IUnitOfWork uow)
{
    public async Task CheckAsync(DateTime nowUtc, CancellationToken ct)
    {
        // Com a regra desligada nada é feito: os alertas já abertos ficam como estão.
        var rule = (await rules.GetEnabledAsync(ct)).FirstOrDefault(r => r.Kind == RuleKind.Silence);
        if (rule is null)
        {
            return;
        }

        var limit = TimeSpan.FromHours((double)rule.ThresholdValue);
        var silent = (await states.GetSilentAsync(nowUtc - limit, ct)).ToDictionary(s => s.FieldId);
        var existing = await alerts.GetByRuleAsync(rule.RuleKey, silent.Keys, ct);
        var byField = existing.ToLookup(a => a.FieldId);

        foreach (var state in silent.Values)
        {
            var triggeredAtUtc = AsUtc(state.LastReadingAtUtc!.Value) + limit;

            // Um alerta por silêncio: resolvido à mão, só volta depois que o sensor voltar e calar de novo.
            // Um alerta ainda aberto de um silêncio anterior é fechado abaixo, na próxima verificação.
            if (byField[state.FieldId].Any(a => a.ResolvedAtUtc is null || a.TriggeredAtUtc >= triggeredAtUtc))
            {
                continue;
            }

            await alerts.AddAsync(new Alert
            {
                FieldId = state.FieldId,
                RuleKey = rule.RuleKey,
                Type = rule.Type,
                Severity = rule.Severity,
                Message = rule.MessageTemplate.Replace("{threshold}", AlertEngineService.Number(rule.ThresholdValue)),
                Values = new AlertValues(rule.ThresholdValue, rule.ThresholdValue, null, null, null, null, null),
                TriggeredAtUtc = triggeredAtUtc
            }, ct);
        }

        // Aberto e não mais em silêncio: chegou leitura, ou o talhão foi excluído.
        var closing = existing.Where(a => a.ResolvedAtUtc is null).ToList();
        var last = (await states.GetManyAsync(closing.Select(a => a.FieldId).ToList(), ct))
            .ToDictionary(s => s.FieldId, s => s.LastReadingAtUtc);

        foreach (var alert in closing)
        {
            var readingAtUtc = last.GetValueOrDefault(alert.FieldId);
            var returned = readingAtUtc > alert.TriggeredAtUtc;

            if (returned || !silent.ContainsKey(alert.FieldId))
            {
                alert.ResolvedAtUtc = returned ? AsUtc(readingAtUtc!.Value) : nowUtc;
            }
        }

        await uow.SaveChangesAsync(ct);
    }

    // O banco devolve as datas sem o fuso, e todas são UTC.
    private static DateTime AsUtc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);
}
