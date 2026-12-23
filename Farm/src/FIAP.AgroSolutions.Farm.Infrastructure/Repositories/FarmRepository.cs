using FIAP.AgroSolutions.Farm.Application.Abstractions;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using FarmEntity = FIAP.AgroSolutions.Farm.Domain.Entities.Farm;

namespace FIAP.AgroSolutions.Farm.Infrastructure.Repositories;

public class FarmRepository : IFarmRepository
{
    private readonly FarmDbContext _db;

    public FarmRepository(FarmDbContext db) => _db = db;

    public async Task<List<Domain.Entities.Farm>> GetAllWithFieldsAsync(Guid ownerUserId, CancellationToken ct)
    {
        return await _db.Farms
            .AsNoTracking()
            .Where(f => f.OwnerUserId == ownerUserId)
            .Include(f => f.Fields)
            .ToListAsync(ct);
    }

    public Task<FarmEntity?> GetByIdAsync(Guid id, Guid ownerUserId, CancellationToken ct) =>
        _db.Farms.FirstOrDefaultAsync(x => x.Id == id && x.OwnerUserId == ownerUserId, ct);

    public Task<List<FarmEntity>> GetAllAsync(Guid ownerUserId, CancellationToken ct) =>
        _db.Farms.AsNoTracking().Where(x => x.OwnerUserId == ownerUserId).ToListAsync(ct);

    public async Task AddAsync(FarmEntity farm, CancellationToken ct)
    {
        await _db.Farms.AddAsync(farm, ct);
        await _db.SaveChangesAsync(ct);
    }

    public async Task UpdateAsync(FarmEntity farm, CancellationToken ct)
    {
        _db.Farms.Update(farm);
        await _db.SaveChangesAsync(ct);
    }

    public async Task DeleteAsync(FarmEntity farm, CancellationToken ct)
    {
        // Os talhões precisam estar carregados para que a exclusão de cada um gere o seu evento.
        await _db.Entry(farm).Collection(x => x.Fields).LoadAsync(ct);
        _db.Farms.Remove(farm);
        await _db.SaveChangesAsync(ct);
    }
}