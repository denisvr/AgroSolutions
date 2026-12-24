using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;

namespace FIAP.AgroSolutions.Alerts.Application.Abstractions;

public interface IAlertRepository
{
    Task<List<Alert>> GetByFieldAsync(Guid fieldId, CancellationToken ct);

    Task<List<Alert>> GetActiveByFieldAsync(Guid fieldId, CancellationToken ct);

    Task<List<Alert>> GetActiveByFieldsAsync(IReadOnlyCollection<Guid> fieldIds, CancellationToken ct);

    Task<Alert?> GetByIdAsync(Guid alertId, CancellationToken ct);

    /// <summary>O alerta aberto de uma regra no talhão, rastreado para poder ser fechado.</summary>
    Task<Alert?> GetActiveByRuleAsync(Guid fieldId, string ruleKey, CancellationToken ct);

    /// <summary>
    /// Os alertas abertos da regra em qualquer talhão, mais todos os dela nos talhões informados;
    /// rastreados para poderem ser fechados.
    /// </summary>
    Task<List<Alert>> GetByRuleAsync(string ruleKey, IReadOnlyCollection<Guid> fieldIds, CancellationToken ct);

    Task AddAsync(Alert alert, CancellationToken ct);

    Task<int> ResolveAsync(Guid alertId, DateTime resolvedAtUtc, CancellationToken ct);

    Task<int> ResolveActiveByTypeAsync(Guid fieldId, AlertType type, DateTime resolvedAtUtc, CancellationToken ct);

    Task<int> ResolveAllActiveAsync(Guid fieldId, DateTime resolvedAtUtc, CancellationToken ct);
}