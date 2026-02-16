using FIAP.AgroSolutions.Alerts.Domain.Entities;

namespace FIAP.AgroSolutions.Alerts.Application.Abstractions;

public interface ISensorReadingsQuery
{
    Task<(List<SensorReading> Items, long Total)> GetPagedAsync(
        Guid fieldId,
        DateTime? fromUtc,
        DateTime? toUtc,
        int page,
        int pageSize,
        CancellationToken ct);

    Task<SensorReading?> GetLastAsync(Guid fieldId, CancellationToken ct);

    Task<(long Count, double AvgDelaySeconds)> GetStats24hAsync(Guid fieldId, DateTime nowUtc, CancellationToken ct);

    Task<List<SensorReading>> GetRangeAsync(Guid fieldId, DateTime fromUtc, DateTime toUtc, CancellationToken ct);
}
