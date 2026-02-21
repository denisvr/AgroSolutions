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
    bool IsEnabled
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
public record RuleEngineMetadataResponse(
    string RuleKind,
    string Description,
    string Behavior
);