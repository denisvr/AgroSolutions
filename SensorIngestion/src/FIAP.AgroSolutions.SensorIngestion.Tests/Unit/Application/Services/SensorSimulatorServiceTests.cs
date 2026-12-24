using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using FluentAssertions;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Unit.Application.Services;

public class SensorSimulatorServiceTests
{
    private sealed class CapturingRepo : IReadingRepository
    {
        public List<SensorReading> Added { get; } = new();

        public Task AddAsync(SensorReading reading, CancellationToken ct)
        {
            Added.Add(reading);
            return Task.CompletedTask;
        }

        public Task<SensorReading?> FindSameAsync(SensorReading reading, CancellationToken ct)
            => Task.FromResult<SensorReading?>(null);

        public Task<List<SensorReading>> GetByFieldAsync(Guid fieldId, DateTime? fromUtc, DateTime? toUtc, int take, CancellationToken ct)
            => Task.FromResult(new List<SensorReading>());

        public Task DeleteByFieldAsync(Guid fieldId, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class NoopOutbox : IOutboxWriter
    {
        public Task EnqueueAsync(string type, string payload, DateTime occurredAtUtc, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class NoopUow : IUnitOfWork
    {
        public Task<int> SaveChangesAsync(CancellationToken ct) => Task.FromResult(1);

        public void DiscardChanges()
        {
        }
    }

    private sealed class StubWeather : IWeatherHistoryClient
    {
        private readonly OpenMeteoArchiveResponse _resp;

        public StubWeather(OpenMeteoArchiveResponse resp) => _resp = resp;

        public Task<OpenMeteoArchiveResponse> GetArchiveAsync(decimal lat, decimal lon, DateOnly start, DateOnly end, CancellationToken ct)
            => Task.FromResult(_resp);
    }

    [Fact]
    public async Task GenerateBurstAsync_ShouldCreate_Count_Readings()
    {
        // Arrange
        var repo = new CapturingRepo();
        var readings = new ReadingService(repo, new NoopOutbox(), new NoopUow());

        // weather não é usado no burst
        var sim = new SensorSimulatorService(readings, new StubWeather(new OpenMeteoArchiveResponse()));

        var fieldId = Guid.NewGuid();

        // Act
        await sim.GenerateBurstAsync(fieldId, count: 20, step: TimeSpan.FromSeconds(60), scenario: "drought", onlyIfEmpty: false, ct: CancellationToken.None);

        // Assert
        repo.Added.Should().HaveCount(20);
        repo.Added.All(x => x.FieldId == fieldId).Should().BeTrue();
        repo.Added.All(x => x.SoilMoisturePercent >= 0 && x.SoilMoisturePercent <= 100).Should().BeTrue();
        repo.Added.All(x => x.RainMm >= 0).Should().BeTrue();
    }

    [Fact]
    public async Task Normal_readings_are_healthy_for_every_crop()
    {
        var repo = new CapturingRepo();
        var sim = new SensorSimulatorService(new ReadingService(repo, new NoopOutbox(), new NoopUow()),
            new StubWeather(new OpenMeteoArchiveResponse()));

        await sim.GenerateBurstAsync(Guid.NewGuid(), count: 500, step: TimeSpan.FromSeconds(60), scenario: "normal", onlyIfEmpty: false, ct: CancellationToken.None);

        // O maior limite de seca é o do café (60%) e o risco de doença começa em 70%.
        repo.Added.Should().OnlyContain(x => x.SoilMoisturePercent >= 60m && x.SoilMoisturePercent < 70m);
    }

    [Fact]
    public async Task Heavy_rain_ends_in_a_storm_and_adds_up_to_a_believable_week()
    {
        var repo = new CapturingRepo();
        var sim = new SensorSimulatorService(new ReadingService(repo, new NoopOutbox(), new NoopUow()),
            new StubWeather(new OpenMeteoArchiveResponse()));

        await sim.GenerateBurstAsync(Guid.NewGuid(), count: 169, step: TimeSpan.FromHours(1), scenario: "heavyrain", onlyIfEmpty: false, ct: CancellationToken.None);

        // A regra mais forte pede 50 mm em uma hora.
        repo.Added[^1].RainMm.Should().BeGreaterThanOrEqualTo(50m);
        // Três tempestades de até 75 mm, mais a garoa.
        repo.Added.Sum(x => x.RainMm).Should().BeLessThan(320m);
    }

    [Fact]
    public async Task Weather_history_keeps_the_rain_of_the_hours_it_skips()
    {
        var yesterday = DateTime.UtcNow.Date.AddDays(-1);
        var archive = new OpenMeteoArchiveResponse
        {
            Hourly = new Hourly
            {
                Time = Enumerable.Range(0, 4).Select(h => yesterday.AddHours(h).ToString("yyyy-MM-ddTHH:mm")).ToArray(),
                Temperature_2m = [20m, 20m, 20m, 20m],
                Precipitation = [0m, 10m, 0m, 0m]
            }
        };
        var repo = new CapturingRepo();
        var sim = new SensorSimulatorService(new ReadingService(repo, new NoopOutbox(), new NoopUow()), new StubWeather(archive));

        await sim.GenerateWeatherHistoryAsync(Guid.NewGuid(), 10m, 10m, days: 2, TimeSpan.FromHours(3), CancellationToken.None);

        repo.Added.Should().HaveCount(2);
        repo.Added[1].RainMm.Should().BeApproximately(10m, 0.1m);
        // 10 mm somam 8 pontos ao solo; o ruído é de no máximo 1,5 por leitura.
        (repo.Added[1].SoilMoisturePercent - repo.Added[0].SoilMoisturePercent).Should().BeGreaterThan(4m);
    }

    [Fact]
    public async Task GenerateWeatherHistoryAsync_ShouldRespectStepMinutes_AndKeepValidRanges()
    {
        // Arrange
        var fieldId = Guid.NewGuid();
        var days = 1;
        var step = TimeSpan.FromMinutes(120);
        var stepMinutes = (int)step.TotalMinutes;

        // IMPORTANT:
        // O simulador calcula startUtc baseado em DateTime.UtcNow internamente.
        // Se a gente montar poucos timestamps “exatos”, um pequeno drift de segundos/ms pode fazer
        // o filtro (diffMinutes % stepMinutes == 0) eliminar tudo.
        //
        // Então geramos um conjunto denso (1 ponto por minuto) dentro de uma janela recente (últimas 6h).
        // Assim, independentemente do startUtc real do simulador, alguns pontos vão bater no step.
        var baseUtc = DateTime.UtcNow.AddHours(-6);
        baseUtc = new DateTime(baseUtc.Year, baseUtc.Month, baseUtc.Day, baseUtc.Hour, baseUtc.Minute, 0, DateTimeKind.Utc);

        const int points = 360; // 6h * 60 min
        var times = Enumerable.Range(0, points)
            .Select(i => baseUtc.AddMinutes(i).ToString("O"))
            .ToArray();

        // Temperatura e precipitação do mesmo tamanho do time[]
        var temps = Enumerable.Range(0, points).Select(i => (decimal?)(20m + (i % 5))).ToArray();     // 20..24
        var precs = Enumerable.Range(0, points).Select(i => (decimal?)((i % 50 == 0) ? 5m : 0m)).ToArray(); // chuva ocasional

        var archive = new OpenMeteoArchiveResponse
        {
            Hourly = new Hourly
            {
                Time = times,
                Temperature_2m = temps,
                Precipitation = precs
            }
        };

        var repo = new CapturingRepo();

        var readings = new ReadingService(repo, new NoopOutbox(), new NoopUow());
        var sim = new SensorSimulatorService(readings, new StubWeather(archive));

        // Act
        await sim.GenerateWeatherHistoryAsync(
            fieldId,
            latitude: 10m,
            longitude: 10m,
            days: days,
            step: step,
            ct: CancellationToken.None);

        // Assert
        repo.Added.Should().NotBeEmpty();

        repo.Added.All(x => x.FieldId == fieldId).Should().BeTrue();
        repo.Added.All(x => x.SoilMoisturePercent >= 0m && x.SoilMoisturePercent <= 100m).Should().BeTrue();
        repo.Added.All(x => x.RainMm >= 0m).Should().BeTrue();

        // Garantir que os timestamps gerados respeitam o step RELATIVO ao primeiro ponto gerado.
        // (Não usamos startUtc interno do simulador, então validamos consistência do step no output.)
        var first = repo.Added.MinBy(x => x.MeasuredAtUtc)!.MeasuredAtUtc;
        foreach (var r in repo.Added)
        {
            var diffMinutes = (int)Math.Round((r.MeasuredAtUtc - first).TotalMinutes);
            (diffMinutes % stepMinutes).Should().Be(0);
        }
    }
}