using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;

namespace FIAP.AgroSolutions.Alerts.Application.Services;

public class AlertsQueryService
{
    private readonly IAlertRepository _alerts;
    private readonly IFieldStateRepository _states;
    private readonly IAlertRuleRepository _rules;

    public AlertsQueryService(IAlertRepository alerts, IFieldStateRepository states, IAlertRuleRepository rules)
    {
        _alerts = alerts;
        _states = states;
        _rules = rules;
    }

    public async Task<List<AlertResponse>> GetAlertsByFieldAsync(Guid fieldId, CancellationToken ct)
    {
        var list = await _alerts.GetByFieldAsync(fieldId, ct);

        return list
            .OrderByDescending(a => a.TriggeredAtUtc)
            .Select(a => new AlertResponse(
                a.Id,
                a.FieldId,
                a.Type.ToString(),
                a.Severity.ToString(),
                a.Message,
                a.TriggeredAtUtc,
                a.ResolvedAtUtc,
                a.Values
            ))
            .ToList();
    }

    public async Task<FieldStatusResponse> GetFieldStatusAsync(Guid fieldId, CancellationToken ct)
    {
        var state = await _states.GetAsync(fieldId, ct);
        var activeAlerts = await _alerts.GetActiveByFieldAsync(fieldId, ct);
        var droughtRule = await GetDroughtRuleAsync(ct);
        var crop = droughtRule is null ? null : await _states.GetCropAsync(fieldId, ct);

        return ToStatus(fieldId, state, activeAlerts, droughtRule, crop);
    }

    /// <summary>Número fixo de consultas, seja qual for a quantidade de talhões.</summary>
    public async Task<List<FieldStatusResponse>> GetFieldStatusesAsync(Guid ownerUserId, CancellationToken ct)
    {
        var crops = await _states.GetCropsByOwnerAsync(ownerUserId, ct);
        var fieldIds = crops.Keys.ToList();

        var states = (await _states.GetManyAsync(fieldIds, ct)).ToDictionary(s => s.FieldId);
        var activeAlerts = (await _alerts.GetActiveByFieldsAsync(fieldIds, ct)).ToLookup(a => a.FieldId);
        var droughtRule = await GetDroughtRuleAsync(ct);

        return fieldIds
            .Select(id => ToStatus(id, states.GetValueOrDefault(id), activeAlerts[id].ToList(), droughtRule, crops[id]))
            .ToList();
    }

    private async Task<Domain.Entities.AlertRule?> GetDroughtRuleAsync(CancellationToken ct) =>
        (await _rules.GetEnabledAsync(ct)).FirstOrDefault(r => r.Type == Domain.Enums.AlertType.Drought);

    private static FieldStatusResponse ToStatus(
        Guid fieldId,
        Domain.Entities.FieldState? state,
        List<Domain.Entities.Alert> activeAlerts,
        Domain.Entities.AlertRule? droughtRule,
        string? crop)
    {
        var activeItems = activeAlerts
            .OrderByDescending(a => a.TriggeredAtUtc)
            .Select(a => new ActiveAlertItem(
                a.Id,
                a.Type.ToString(),
                a.Severity.ToString(),
                a.Message,
                a.TriggeredAtUtc,
                a.Values
            ))
            .ToList();

        var status = activeAlerts.Count == 0
            ? "Normal"
            : ComputeOverallStatus(activeAlerts);

        decimal? droughtLimit = droughtRule is null ? null : CropDroughtLimits.LimitFor(droughtRule, crop);

        return new FieldStatusResponse(
            fieldId,
            status,
            state?.LastSoilMoisturePercent,
            state?.LastReadingAtUtc,
            state?.UpdatedAtUtc ?? DateTime.UtcNow,
            activeItems,
            droughtLimit,
            state?.LastTemperatureC
        );
    }

    private static string ComputeOverallStatus(List<Domain.Entities.Alert> activeAlerts)
    {
        var maxSeverity = activeAlerts.Max(a => a.Severity);

        return maxSeverity switch
        {
            AlertSeverity.Critical => "Critical",
            AlertSeverity.Warning => "Warning",
            AlertSeverity.Info => "Info",
            _ => "Info"
        };
    }
}