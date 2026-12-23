using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Domain.Entities;

namespace FIAP.AgroSolutions.Alerts.Application.Abstractions;

public interface IReadingsQuery
{
    Task<bool> ExistsAsync(Guid readingId, CancellationToken ct);

    Task AddAsync(SensorReading reading, CancellationToken ct);

    /// <summary>Soma a chuva salva no intervalo (fromUtc, toUtc].</summary>
    Task<decimal> SumRainAsync(Guid fieldId, DateTime fromUtc, DateTime toUtc, CancellationToken ct);

    Task<PagedResult<ReadingResponse>> GetByFieldPagedAsync(ReadingsQueryRequest req, CancellationToken ct);
}