using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Outbox;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;
using FIAP.AgroSolutions.SensorIngestion.Tests.TestCommon.Db;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Integration.Application.Services;

/// <summary>A sensor that lost the answer sends the same reading again.</summary>
public sealed class ResentReadingTests : IAsyncDisposable
{
    private static readonly CreateReadingRequest Reading = new(
        Guid.NewGuid(), 55m, 26m, 1.2m, new DateTime(2026, 3, 1, 12, 0, 0, DateTimeKind.Utc));

    private readonly SqliteInMemoryDb _db = new();
    private readonly IngestionDbContext _ctx;

    public ResentReadingTests() => _ctx = IngestionDbContextFactory.Create(_db.Connection);

    // Um contexto por envio, como em cada requisição.
    private async Task<ReadingResult> Send(CreateReadingRequest request, Func<IReadingRepository, IReadingRepository>? wrap = null)
    {
        await using var ctx = IngestionDbContextFactory.Create(_db.Connection);
        IReadingRepository readings = new ReadingRepository(ctx);
        var service = new ReadingService(wrap?.Invoke(readings) ?? readings, new OutboxWriter(ctx), ctx);
        return await service.CreateAsync(request, default);
    }

    [Fact]
    public async Task A_resent_reading_is_the_stored_one_and_publishes_nothing()
    {
        var first = await Send(Reading);
        var again = await Send(Reading);

        first.Repeated.Should().BeFalse();
        again.Repeated.Should().BeTrue();
        again.Reading.Id.Should().Be(first.Reading.Id);
        again.Reading.ReceivedAtUtc.Should().Be(first.Reading.ReceivedAtUtc);
        _ctx.SensorReadings.Should().ContainSingle();
        _ctx.OutboxMessages.Should().ContainSingle();
    }

    [Fact]
    public async Task Different_values_at_the_same_instant_are_both_kept()
    {
        await Send(Reading);

        foreach (var other in new[]
        {
            Reading with { SoilMoisturePercent = 56m },
            Reading with { TemperatureC = 27m },
            Reading with { RainMm = 0m },
        })
        {
            (await Send(other)).Repeated.Should().BeFalse();
        }

        _ctx.SensorReadings.Should().HaveCount(4);
        _ctx.OutboxMessages.Should().HaveCount(4);
    }

    [Fact]
    public async Task The_same_values_in_another_field_are_another_reading()
    {
        await Send(Reading);

        (await Send(Reading with { FieldId = Guid.NewGuid() })).Repeated.Should().BeFalse();

        _ctx.SensorReadings.Should().HaveCount(2);
    }

    [Fact]
    public async Task Values_are_kept_with_two_decimals_and_a_resend_is_recognised()
    {
        var precise = Reading with { SoilMoisturePercent = 55.125m, TemperatureC = -3.00499m, RainMm = 0.005m };

        var first = await Send(precise);
        var again = await Send(precise);

        again.Repeated.Should().BeTrue();
        (first.Reading.SoilMoisturePercent, first.Reading.TemperatureC, first.Reading.RainMm)
            .Should().Be((55.13m, -3m, 0.01m));
        _ctx.OutboxMessages.Should().ContainSingle().Which.Payload.Should().Contain("\"soilMoisturePercent\":55.13");
    }

    [Fact]
    public async Task Two_sends_at_the_same_time_keep_one_reading()
    {
        var first = await Send(Reading);

        // A primeira busca não vê a leitura que a outra requisição está gravando.
        var again = await Send(Reading, readings => new MissesOnce(readings));

        again.Repeated.Should().BeTrue();
        again.Reading.Id.Should().Be(first.Reading.Id);
        _ctx.SensorReadings.Should().ContainSingle();
        _ctx.OutboxMessages.Should().ContainSingle();
    }

    [Fact]
    public async Task A_save_that_fails_for_another_reason_is_still_an_error()
    {
        await _ctx.Database.ExecuteSqlRawAsync("DROP TABLE OutboxMessages");

        var send = () => Send(Reading);

        await send.Should().ThrowAsync<DbUpdateException>();
    }

    public async ValueTask DisposeAsync()
    {
        await _ctx.DisposeAsync();
        await _db.DisposeAsync();
    }

    private sealed class MissesOnce(IReadingRepository inner) : IReadingRepository
    {
        private bool _missed;

        public Task<SensorReading?> FindSameAsync(SensorReading reading, CancellationToken ct)
        {
            if (_missed)
            {
                return inner.FindSameAsync(reading, ct);
            }

            _missed = true;
            return Task.FromResult<SensorReading?>(null);
        }

        public Task AddAsync(SensorReading reading, CancellationToken ct) => inner.AddAsync(reading, ct);

        public Task<List<SensorReading>> GetByFieldAsync(Guid fieldId, DateTime? fromUtc, DateTime? toUtc, int take, CancellationToken ct) =>
            inner.GetByFieldAsync(fieldId, fromUtc, toUtc, take, ct);

        public Task DeleteByFieldAsync(Guid fieldId, CancellationToken ct) => inner.DeleteByFieldAsync(fieldId, ct);
    }
}
