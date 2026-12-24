using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Domain.Entities;

namespace FIAP.AgroSolutions.Alerts.Application.Services;

public class SensorsQueryService
{
    private readonly ISensorReadingsQuery _readings;
    private readonly IFieldStateRepository _states;

    public SensorsQueryService(ISensorReadingsQuery readings, IFieldStateRepository states)
    {
        _readings = readings;
        _states = states;
    }

    public async Task<SensorSummaryResponse> GetSummaryAsync(Guid fieldId, CancellationToken ct)
    {
        var state = await _states.GetAsync(fieldId, ct);
        var last = await _readings.GetLastAsync(fieldId, ct);

        var now = DateTime.UtcNow;
        var (count24h, avgDelay) = await _readings.GetStats24hAsync(fieldId, now, ct);

        // Status simples: se a última leitura foi há <= 10min, Online; senão Offline
        var lastMeasured = last?.MeasuredAtUtc ?? state?.LastReadingAtUtc;
        var isOnline = lastMeasured is not null && (now - lastMeasured.Value) <= TimeSpan.FromMinutes(10);

        return new SensorSummaryResponse(
            fieldId,
            isOnline ? "Online" : "Offline",
            last?.MeasuredAtUtc ?? state?.LastReadingAtUtc,
            last?.ReceivedAtUtc ?? state?.UpdatedAtUtc,
            last?.SoilMoisturePercent ?? state?.LastSoilMoisturePercent,
            last?.TemperatureC ?? state?.LastTemperatureC,
            last?.RainMm ?? state?.LastRainMm,
            count24h,
            avgDelay
        );
    }

    public async Task<PagedResponse<SensorReadingResponse>> GetReadingsAsync(
        Guid fieldId,
        DateTime? fromUtc,
        DateTime? toUtc,
        int page,
        int pageSize,
        CancellationToken ct)
    {
        var (items, total) = await _readings.GetPagedAsync(fieldId, fromUtc, toUtc, page, pageSize, ct);

        var mapped = items.Select(Map).ToList();

        var totalPages = (int)Math.Ceiling(total / (double)pageSize);

        return new PagedResponse<SensorReadingResponse>(
            mapped,
            page <= 0 ? 1 : page,
            pageSize <= 0 ? 25 : pageSize,
            total,
            Math.Max(totalPages, 1)
        );
    }

    public async Task<SensorSeriesResponse> GetSeriesAsync(
        Guid fieldId,
        DateTime fromUtc,
        DateTime toUtc,
        int bucketMinutes,
        CancellationToken ct)
    {
        bucketMinutes = bucketMinutes <= 0 ? 15 : bucketMinutes;
        bucketMinutes = Math.Clamp(bucketMinutes, 1, 240);

        var list = await _readings.GetRangeAsync(fieldId, fromUtc, toUtc, ct);

        // Bucket in-memory (simples e seguro). Para volumes gigantes, depois otimizamos.
        var points = list
            .GroupBy(x => TruncateToBucket(x.MeasuredAtUtc, bucketMinutes))
            .OrderBy(g => g.Key)
            .Select(g => new SensorSeriesPoint(
                g.Key,
                Avg(g.Select(x => x.SoilMoisturePercent)),
                Avg(g.Select(x => x.TemperatureC)),
                g.Sum(x => x.RainMm),
                g.Count()
            ))
            .ToList();

        return new SensorSeriesResponse(fieldId, fromUtc, toUtc, bucketMinutes, points);
    }

    private static SensorReadingResponse Map(SensorReading x)
    {
        var delay = (int)Math.Max(0, (x.ReceivedAtUtc - x.MeasuredAtUtc).TotalSeconds);

        return new SensorReadingResponse(
            x.Id,
            x.FieldId,
            x.SoilMoisturePercent,
            x.TemperatureC,
            x.RainMm,
            x.MeasuredAtUtc,
            x.ReceivedAtUtc,
            delay
        );
    }

    private static decimal Avg(IEnumerable<decimal> values)
    {
        var arr = values as decimal[] ?? values.ToArray();
        return arr.Length == 0 ? 0 : arr.Average();
    }

    private static DateTime TruncateToBucket(DateTime utc, int bucketMinutes)
    {
        // Assume UTC já. Os blocos são contados a partir da época Unix, então valem para qualquer tamanho.
        var size = TimeSpan.FromMinutes(bucketMinutes).Ticks;
        var sinceEpoch = utc.Ticks - DateTime.UnixEpoch.Ticks;
        // Antes de 1970 o resto é negativo, e o bloco começa um tamanho antes.
        var intoBucket = (sinceEpoch % size + size) % size;
        return DateTime.UnixEpoch.AddTicks(sinceEpoch - intoBucket);
    }
}