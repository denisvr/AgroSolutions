using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.Alerts.Infrastructure.Queries;

public class SensorReadingsQuery : ISensorReadingsQuery
{
    private readonly AlertsDbContext _db;

    public SensorReadingsQuery(AlertsDbContext db) => _db = db;

    public async Task<(List<SensorReading> Items, long Total)> GetPagedAsync(
        Guid fieldId,
        DateTime? fromUtc,
        DateTime? toUtc,
        int page,
        int pageSize,
        CancellationToken ct)
    {
        page = page <= 0 ? 1 : page;
        pageSize = pageSize <= 0 ? 25 : pageSize;
        pageSize = Math.Min(pageSize, 200);

        var q = _db.SensorReadings.AsNoTracking().Where(x => x.FieldId == fieldId);

        if (fromUtc is not null)
        {
            var f = EnsureUtc(fromUtc.Value);
            q = q.Where(x => x.MeasuredAtUtc >= f);
        }

        if (toUtc is not null)
        {
            var t = EnsureUtc(toUtc.Value);
            q = q.Where(x => x.MeasuredAtUtc <= t);
        }

        var total = await q.LongCountAsync(ct);

        var items = await q
            .OrderByDescending(x => x.MeasuredAtUtc)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(ct);

        return (items, total);
    }

    public Task<SensorReading?> GetLastAsync(Guid fieldId, CancellationToken ct)
    {
        return _db.SensorReadings.AsNoTracking()
            .Where(x => x.FieldId == fieldId)
            .OrderByDescending(x => x.MeasuredAtUtc)
            .FirstOrDefaultAsync(ct);
    }

    public async Task<(long Count, double AvgDelaySeconds)> GetStats24hAsync(Guid fieldId, DateTime nowUtc, CancellationToken ct)
    {
        nowUtc = EnsureUtc(nowUtc);
        var fromUtc = nowUtc.AddHours(-24);

        var q = _db.SensorReadings.AsNoTracking()
            .Where(x => x.FieldId == fieldId && x.MeasuredAtUtc >= fromUtc && x.MeasuredAtUtc <= nowUtc);

        var count = await q.LongCountAsync(ct);

        if (count == 0)
        {
            return (0, 0);
        }

        // Delay em segundos (Received - Measured)
        var avgDelay = await q
            .Select(x => EF.Functions.DateDiffSecond(x.MeasuredAtUtc, x.ReceivedAtUtc))
            .AverageAsync(ct);

        return (count, avgDelay);
    }

    public Task<List<SensorReading>> GetRangeAsync(Guid fieldId, DateTime fromUtc, DateTime toUtc, CancellationToken ct)
    {
        fromUtc = EnsureUtc(fromUtc);
        toUtc = EnsureUtc(toUtc);

        return _db.SensorReadings.AsNoTracking()
            .Where(x => x.FieldId == fieldId && x.MeasuredAtUtc >= fromUtc && x.MeasuredAtUtc <= toUtc)
            .OrderBy(x => x.MeasuredAtUtc)
            .ToListAsync(ct);
    }

    private static DateTime EnsureUtc(DateTime dt) =>
        dt.Kind == DateTimeKind.Utc ? dt : DateTime.SpecifyKind(dt, DateTimeKind.Utc);
}
