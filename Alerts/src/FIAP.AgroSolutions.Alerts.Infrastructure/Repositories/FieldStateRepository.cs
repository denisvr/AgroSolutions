using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.Alerts.Infrastructure.Repositories;

public class FieldStateRepository : IFieldStateRepository
{
    private readonly AlertsDbContext _db;

    public FieldStateRepository(AlertsDbContext db) => _db = db;

    public async Task<FieldState?> GetAsync(Guid fieldId, CancellationToken ct)
    {
        return await _db.FieldStates
        .Include(x => x.Rules)
        .FirstOrDefaultAsync(x => x.FieldId == fieldId, ct);
    }

    public Task<string?> GetCropAsync(Guid fieldId, CancellationToken ct) =>
        _db.KnownFields.Where(x => x.FieldId == fieldId).Select(x => x.Crop).FirstOrDefaultAsync(ct);

    public Task<List<FieldState>> GetManyAsync(IReadOnlyCollection<Guid> fieldIds, CancellationToken ct) =>
        _db.FieldStates.AsNoTracking().Where(x => fieldIds.Contains(x.FieldId)).ToListAsync(ct);

    public Task<Dictionary<Guid, string?>> GetCropsByOwnerAsync(Guid ownerUserId, CancellationToken ct) =>
        _db.KnownFields
            .Where(x => x.OwnerUserId == ownerUserId && !x.Deleted)
            .ToDictionaryAsync(x => x.FieldId, x => x.Crop, ct);

    public Task<List<FieldState>> GetSilentAsync(DateTime lastReadingUpToUtc, CancellationToken ct) =>
        _db.FieldStates.AsNoTracking()
            .Where(x => x.LastReadingAtUtc <= lastReadingUpToUtc
                && _db.KnownFields.Any(f => f.FieldId == x.FieldId && !f.Deleted))
            .ToListAsync(ct);

    public async Task UpsertAsync(FieldState state, CancellationToken ct)
    {
        // O estado vindo do GetAsync já é rastreado: o commit grava o que mudou, sem consultar de novo.
        // Só as regras novas da lista precisam ser notadas, o que o EF faz no SaveChanges.
        if (_db.Entry(state).State != EntityState.Detached)
        {
            return;
        }

        var existing = await _db.FieldStates
            .Include(x => x.Rules)
            .FirstOrDefaultAsync(x => x.FieldId == state.FieldId, ct);

        if (existing is null)
        {
            _db.FieldStates.Add(state);
            return;
        }

        _db.Entry(existing).CurrentValues.SetValues(state);

        foreach (var rs in state.Rules)
        {
            var current = existing.Rules.FirstOrDefault(x => x.RuleKey == rs.RuleKey);
            if (current is null)
            {
                existing.Rules.Add(rs);
            }
            else
            {
                _db.Entry(current).CurrentValues.SetValues(rs);
            }
        }
    }

    public async Task ClearFieldAsync(Guid fieldId, DateTime? clearedAtUtc, CancellationToken ct)
    {
        await using var transaction = await _db.Database.BeginTransactionAsync(ct);

        if (clearedAtUtc is { } clearedAt
            && await _db.SensorReadings.AnyAsync(x => x.FieldId == fieldId && x.ReceivedAtUtc >= clearedAt, ct))
        {
            return;
        }

        await _db.Alerts.Where(x => x.FieldId == fieldId).ExecuteDeleteAsync(ct);
        await _db.RuleStates.Where(x => x.FieldId == fieldId).ExecuteDeleteAsync(ct);
        await _db.FieldStates.Where(x => x.FieldId == fieldId).ExecuteDeleteAsync(ct);
        await _db.SensorReadings.Where(x => x.FieldId == fieldId).ExecuteDeleteAsync(ct);

        await transaction.CommitAsync(ct);
    }
}
