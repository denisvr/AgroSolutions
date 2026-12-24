namespace FIAP.AgroSolutions.Alerts.Application.DTOs;

public record RuleEngineRuleResponse(
    Guid Id,
    string RuleKey,
    string Name,
    string Kind,
    string Metric,
    string Operator,
    decimal ThresholdValue,
    int? DurationMinutes,
    int? CooldownMinutes,
    bool IsEnabled,
    string Type,
    string Severity,
    string? SecondaryMetric,
    decimal? SecondaryMinValue,
    decimal? SecondaryMaxValue,
    decimal? ClearMargin
);

public record RuleStateResponse(
    string RuleKey,
    string RuleName,
    bool AlertActive,
    DateTime? WindowStartUtc,
    DateTime? LastTriggeredAtUtc,
    DateTime UpdatedAtUtc,
    double? MinutesInCondition,
    double? CooldownRemainingMinutes
);

public record CropDroughtLimitResponse(
    string Crop,
    decimal LimitPercent
);

/// <param name="DefaultLimitPercent">Limite da regra de seca, usado nas demais culturas; nulo sem regra ativa.</param>
public record CropDroughtLimitsResponse(
    decimal? DefaultLimitPercent,
    List<CropDroughtLimitResponse> Crops
);