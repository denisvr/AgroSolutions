using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;
using FIAP.AgroSolutions.SensorIngestion.Tests.TestCommon.Db;
using FluentAssertions;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Integration.Application.Services;

public sealed class SensorKeyServiceTests : IAsyncDisposable
{
    private readonly SqliteInMemoryDb _db = new();
    private readonly Guid _fieldId = Guid.NewGuid();

    // Um pedido com a chave antiga já foi autenticado quando a chave é trocada.
    [Fact]
    public async Task The_use_of_a_replaced_key_is_not_written_on_the_new_one()
    {
        await using var ctx = Context();
        var service = new SensorKeyService(new SensorKeyRepository(ctx), ctx);
        var old = await service.CreateAsync(_fieldId, CancellationToken.None);
        var current = await service.CreateAsync(_fieldId, CancellationToken.None);

        await service.MarkUsedAsync(_fieldId, old.Key, CancellationToken.None);
        (await LastUsed()).Should().BeNull();

        await service.MarkUsedAsync(_fieldId, current.Key, CancellationToken.None);
        (await LastUsed()).Should().NotBeNull();
    }

    [Fact]
    public async Task Two_first_keys_created_at_once_both_succeed_and_the_last_one_stays()
    {
        await using var ctx = Context();
        await using var other = Context();
        string? winner = null;
        var repository = new RacingRepository(new SensorKeyRepository(ctx), async () => winner =
            (await new SensorKeyService(new SensorKeyRepository(other), other).CreateAsync(_fieldId, CancellationToken.None)).Key);

        var created = await new SensorKeyService(repository, ctx).CreateAsync(_fieldId, CancellationToken.None);

        await using var check = Context();
        var service = new SensorKeyService(new SensorKeyRepository(check), check);
        check.KnownFields.Add(new() { FieldId = _fieldId, OwnerUserId = Guid.NewGuid() });
        await check.SaveChangesAsync();
        (await service.FindFieldAsync(created.Key, CancellationToken.None)).Should().Be(_fieldId);
        (await service.FindFieldAsync(winner!, CancellationToken.None)).Should().BeNull();
    }

    private IngestionDbContext Context() => IngestionDbContextFactory.Create(_db.Connection);

    private async Task<DateTime?> LastUsed()
    {
        await using var ctx = Context();
        return ctx.SensorKeys.Single().LastUsedAtUtc;
    }

    public ValueTask DisposeAsync() => _db.DisposeAsync();

    /// <summary>Another request creates the key right after this one found none.</summary>
    private sealed class RacingRepository(ISensorKeyRepository inner, Func<Task> race) : ISensorKeyRepository
    {
        private Func<Task>? _race = race;

        public async Task<SensorKey?> FindByFieldAsync(Guid fieldId, CancellationToken ct)
        {
            var found = await inner.FindByFieldAsync(fieldId, ct);
            if (_race is { } run)
            {
                _race = null;
                await run();
            }

            return found;
        }

        public Task<SensorKey?> FindActiveByHashAsync(byte[] keyHash, CancellationToken ct) =>
            inner.FindActiveByHashAsync(keyHash, ct);

        public void Add(SensorKey key) => inner.Add(key);

        public void Remove(SensorKey key) => inner.Remove(key);

        public Task TouchAsync(Guid fieldId, byte[] keyHash, DateTime now, DateTime olderThan, CancellationToken ct) =>
            inner.TouchAsync(fieldId, keyHash, now, olderThan, ct);
    }
}
