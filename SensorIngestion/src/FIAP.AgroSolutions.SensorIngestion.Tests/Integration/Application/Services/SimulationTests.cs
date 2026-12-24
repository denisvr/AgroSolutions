using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Outbox;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;
using FIAP.AgroSolutions.SensorIngestion.Tests.TestCommon.Db;
using FluentAssertions;
using System.Text.Json;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Integration.Application.Services;

public sealed class SimulationTests : IAsyncDisposable
{
    private readonly SqliteInMemoryDb _db = new();
    private readonly IngestionDbContext _ctx;
    private readonly Guid _fieldId = Guid.NewGuid();
    private readonly SensorReading _old;
    private readonly SensorReading _otherField;

    public SimulationTests()
    {
        _ctx = IngestionDbContextFactory.Create(_db.Connection);
        _old = new SensorReading { FieldId = _fieldId, MeasuredAtUtc = DateTime.UtcNow.AddDays(-1) };
        _otherField = new SensorReading { FieldId = Guid.NewGuid(), MeasuredAtUtc = DateTime.UtcNow };
        _ctx.SensorReadings.AddRange(_old, _otherField);
        _ctx.SaveChanges();
    }

    private SensorSimulatorService Simulator(IWeatherHistoryClient weather) =>
        new(new ReadingService(new ReadingRepository(_ctx), new OutboxWriter(_ctx), _ctx), weather);

    private List<SensorReading> Readings() =>
        _ctx.SensorReadings.Where(x => x.FieldId == _fieldId).OrderBy(x => x.MeasuredAtUtc).ToList();

    [Fact]
    public async Task A_burst_replaces_the_readings_of_the_field_and_says_so_before_sending_the_new_ones()
    {
        await Simulator(new Weather()).GenerateBurstAsync(_fieldId, 3, TimeSpan.FromHours(1), "normal", onlyIfEmpty: false, CancellationToken.None);

        Readings().Should().HaveCount(3).And.NotContain(x => x.Id == _old.Id);
        _ctx.SensorReadings.Should().Contain(x => x.Id == _otherField.Id);

        var events = _ctx.OutboxMessages.OrderBy(x => x.OccurredAtUtc).ToList();
        events.Select(x => x.Type).Should().Equal(
            "SensorReadingsCleared", "SensorReadingReceived", "SensorReadingReceived", "SensorReadingReceived");
        events[0].Payload.Should().Contain("\"eventType\":\"SensorReadingsCleared\"").And.Contain(_fieldId.ToString());

        // O Alerts usa o instante da limpeza para não apagar o que chegou depois dela.
        var clearedAt = JsonDocument.Parse(events[0].Payload).RootElement.GetProperty("clearedAtUtc").GetDateTime();
        Readings().Should().OnlyContain(x => x.ReceivedAtUtc >= clearedAt);
    }

    [Fact]
    public async Task A_burst_ends_now()
    {
        var before = DateTime.UtcNow;

        await Simulator(new Weather()).GenerateBurstAsync(_fieldId, 49, TimeSpan.FromMinutes(30), "drought", onlyIfEmpty: false, CancellationToken.None);

        var readings = Readings();
        readings[^1].MeasuredAtUtc.Should().BeOnOrAfter(before).And.BeOnOrBefore(DateTime.UtcNow);
        (readings[^1].MeasuredAtUtc - readings[0].MeasuredAtUtc).Should().Be(TimeSpan.FromHours(24));
        readings.Should().OnlyContain(x => x.RainMm == 0);
    }

    [Fact]
    public async Task Weather_history_skips_the_hours_still_to_come()
    {
        var today = DateTime.UtcNow.Date;
        var weather = new Weather(Enumerable.Range(0, 48).Select(h => today.AddHours(h)).ToArray());

        await Simulator(weather).GenerateWeatherHistoryAsync(_fieldId, 0, 0, days: 1, TimeSpan.FromHours(1), CancellationToken.None);

        var now = DateTime.UtcNow;
        Readings().Should().NotBeEmpty().And.OnlyContain(x => x.MeasuredAtUtc <= now && x.Id != _old.Id);
    }

    [Fact]
    public async Task A_failed_weather_call_deletes_nothing()
    {
        var run = () => Simulator(new Weather(fails: true))
            .GenerateWeatherHistoryAsync(_fieldId, 0, 0, days: 1, TimeSpan.FromHours(1), CancellationToken.None);

        await run.Should().ThrowAsync<HttpRequestException>();

        Readings().Should().ContainSingle().Which.Id.Should().Be(_old.Id);
        _ctx.OutboxMessages.Should().BeEmpty();
    }

    public async ValueTask DisposeAsync()
    {
        await _ctx.DisposeAsync();
        await _db.DisposeAsync();
    }

    private sealed class Weather(DateTime[]? hours = null, bool fails = false) : IWeatherHistoryClient
    {
        public Task<OpenMeteoArchiveResponse> GetArchiveAsync(decimal lat, decimal lon, DateOnly start, DateOnly end, CancellationToken ct) =>
            fails
                ? throw new HttpRequestException("Open-Meteo is down")
                : Task.FromResult(new OpenMeteoArchiveResponse
                {
                    Hourly = new Hourly
                    {
                        Time = (hours ?? []).Select(x => x.ToString("yyyy-MM-ddTHH:mm")).ToArray(),
                        Temperature_2m = (hours ?? []).Select(_ => (decimal?)25m).ToArray(),
                        Precipitation = (hours ?? []).Select(_ => (decimal?)0m).ToArray()
                    }
                });
    }
}
