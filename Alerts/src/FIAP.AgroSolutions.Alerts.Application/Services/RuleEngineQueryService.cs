using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Alerts.Domain.Enums;

public class RuleEngineQueryService
{
    private readonly IAlertRuleRepository _rules;
    private readonly IFieldStateRepository _states;

    public RuleEngineQueryService(IAlertRuleRepository rules, IFieldStateRepository states)
    {
        _rules = rules;
        _states = states;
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

        return state.Rules.Select(rs =>
        {
            var rule = rules.FirstOrDefault(r => r.RuleKey == rs.RuleKey);

            double? minutesInCondition = (now - rs.WindowStartUtc)?.TotalMinutes;
            double? cooldownRemaining = null;

            if (rule?.CooldownMinutes is not null && rs.LastTriggeredAtUtc is not null && now is not null)
            {
                var cooldown = TimeSpan.FromMinutes(rule.CooldownMinutes.Value);
                var elapsed = now.Value - rs.LastTriggeredAtUtc.Value;

                if (elapsed < cooldown)
                {
                    cooldownRemaining = (cooldown - elapsed).TotalMinutes;
                }
            }

            return new RuleStateResponse(
                rs.RuleKey,
                rule?.Name ?? rs.RuleKey,
                rs.AlertActive,
                rs.WindowStartUtc,
                rs.LastTriggeredAtUtc,
                rs.UpdatedAtUtc,
                minutesInCondition,
                cooldownRemaining
            );
        }).ToList();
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