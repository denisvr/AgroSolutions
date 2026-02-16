using FIAP.AgroSolutions.Alerts.Application.DTOs;

namespace FIAP.AgroSolutions.Alerts.Application.Abstractions;

public interface ISensorsQueryService
{
    Task<SensorSummaryResponse> GetSummaryAsync(Guid fieldId, CancellationToken ct);

    Task<PagedResponse<SensorReadingResponse>> GetReadingsAsync(
        Guid fieldId,
        DateTime? fromUtc,
        DateTime? toUtc,
        int page,
        int pageSize,
        CancellationToken ct);

    Task<SensorSeriesResponse> GetSeriesAsync(
        Guid fieldId,
        DateTime fromUtc,
        DateTime toUtc,
        int bucketMinutes,
        CancellationToken ct);
}
