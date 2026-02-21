using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;

public class ReadingRepository : IReadingRepository
{
    private readonly IngestionDbContext _db;

    public ReadingRepository(IngestionDbContext db) => _db = db;

    public async Task AddAsync(SensorReading reading, CancellationToken ct)
    {
        await _db.SensorReadings.AddAsync(reading, ct);
    }

    public async Task<List<SensorReading>> GetByFieldAsync(Guid fieldId, DateTime? fromUtc, DateTime? toUtc, int take, CancellationToken ct)
    {
        var q = _db.SensorReadings.AsNoTracking().Where(x => x.FieldId == fieldId);

        if (fromUtc.HasValue)
        {
            q = q.Where(x => x.MeasuredAtUtc >= fromUtc.Value);
        }

        if (toUtc.HasValue)
        {
            q = q.Where(x => x.MeasuredAtUtc <= toUtc.Value);
        }

        return await q
            .OrderByDescending(x => x.MeasuredAtUtc)
            .Take(take)
            .ToListAsync(ct);
    }

    public async Task<SensorReading?> GetLastByFieldAsync(Guid fieldId, CancellationToken ct)
    {
        return await _db.SensorReadings
            .Where(r => r.FieldId == fieldId)
            .OrderByDescending(r => r.MeasuredAtUtc)
            .FirstOrDefaultAsync(ct);
    }

    public async Task<SensorReading?> GetLastBeforeAsync(Guid fieldId, DateTime utc, CancellationToken ct)
    {
        return await _db.SensorReadings
            .Where(r => r.FieldId == fieldId && r.MeasuredAtUtc < utc)
            .OrderByDescending(r => r.MeasuredAtUtc)
            .FirstOrDefaultAsync(ct);
    }
}