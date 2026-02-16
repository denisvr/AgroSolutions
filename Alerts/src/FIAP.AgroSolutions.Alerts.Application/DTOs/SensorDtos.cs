namespace FIAP.AgroSolutions.Alerts.Application.DTOs;

public record SensorReadingResponse(
    Guid Id,
    Guid FieldId,
    decimal SoilMoisturePercent,
    decimal TemperatureC,
    decimal RainMm,
    DateTime MeasuredAtUtc,
    DateTime ReceivedAtUtc,
    int DelaySeconds
);

public record PagedResponse<T>(
    IReadOnlyList<T> Items,
    int Page,
    int PageSize,
    long TotalItems,
    int TotalPages
);

public record SensorSummaryResponse(
    Guid FieldId,
    string Status,
    DateTime? LastMeasuredAtUtc,
    DateTime? LastReceivedAtUtc,
    decimal? LastSoilMoisturePercent,
    decimal? LastTemperatureC,
    decimal? LastRainMm,
    long Readings24h,
    double AvgDelaySeconds24h
);

public record SensorSeriesPoint(
    DateTime BucketStartUtc,
    decimal AvgSoilMoisturePercent,
    decimal AvgTemperatureC,
    decimal SumRainMm,
    int Count
);

public record SensorSeriesResponse(
    Guid FieldId,
    DateTime FromUtc,
    DateTime ToUtc,
    int BucketMinutes,
    IReadOnlyList<SensorSeriesPoint> Points
);
public sealed record ReadingResponse(
    Guid Id,
    Guid FieldId,
    decimal SoilMoisturePercent,
    decimal TemperatureC,
    decimal RainMm,
    DateTime MeasuredAtUtc,
    DateTime ReceivedAtUtc
);
public enum ReadingsSort
{
    MeasuredAtDesc = 1,
    MeasuredAtAsc = 2,
    ReceivedAtDesc = 3,
    ReceivedAtAsc = 4
}

public sealed record ReadingsQueryRequest(
    Guid FieldId,
    DateTime? FromUtc,
    DateTime? ToUtc,
    int Page = 1,
    int PageSize = 50,
    ReadingsSort Sort = ReadingsSort.MeasuredAtDesc
);