using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;

public class SensorKeyRepository(IngestionDbContext db) : ISensorKeyRepository
{
    public async Task<SensorKey?> FindByFieldAsync(Guid fieldId, CancellationToken ct) =>
        await db.SensorKeys.FindAsync([fieldId], ct);

    public Task<SensorKey?> FindActiveByHashAsync(byte[] keyHash, CancellationToken ct) =>
        db.SensorKeys.AsNoTracking()
            .Where(k => k.KeyHash == keyHash && db.KnownFields.Any(f => f.FieldId == k.FieldId && !f.Deleted))
            .SingleOrDefaultAsync(ct);

    public void Add(SensorKey key) => db.SensorKeys.Add(key);

    public void Remove(SensorKey key) => db.SensorKeys.Remove(key);

    public Task TouchAsync(Guid fieldId, byte[] keyHash, DateTime now, DateTime olderThan, CancellationToken ct) =>
        db.SensorKeys
            .Where(k => k.FieldId == fieldId && k.KeyHash == keyHash && (k.LastUsedAtUtc == null || k.LastUsedAtUtc < olderThan))
            .ExecuteUpdateAsync(s => s.SetProperty(k => k.LastUsedAtUtc, now), ct);
}
