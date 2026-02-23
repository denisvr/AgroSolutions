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
        public SensorReading? LastBefore { get; set; }
        public SensorReading? Last { get; set; }

        public Task AddAsync(SensorReading reading, CancellationToken ct)
        {
            Added.Add(reading);
            return Task.CompletedTask;
        }

        public Task<List<SensorReading>> GetByFieldAsync(Guid fieldId, DateTime? fromUtc, DateTime? toUtc, int take, CancellationToken ct)
            => Task.FromResult(new List<SensorReading>());

        public Task<SensorReading?> GetLastByFieldAsync(Guid fieldId, CancellationToken ct)
            => Task.FromResult(Last);

        public Task<SensorReading?> GetLastBeforeAsync(Guid fieldId, DateTime utc, CancellationToken ct)
            => Task.FromResult(LastBefore);
    }

    private sealed class NoopOutbox : IOutboxWriter
    {
        public Task EnqueueAsync(string type, string payload, DateTime occurredAtUtc, CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class NoopUow : IUnitOfWork
    {
        public Task<int> SaveChangesAsync(CancellationToken ct) => Task.FromResult(1);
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
        await sim.GenerateBurstAsync(fieldId, count: 20, step: TimeSpan.FromSeconds(60), scenario: "drought", ct: CancellationToken.None);

        // Assert
        repo.Added.Should().HaveCount(20);
        repo.Added.All(x => x.FieldId == fieldId).Should().BeTrue();
        repo.Added.All(x => x.SoilMoisturePercent >= 0 && x.SoilMoisturePercent <= 100).Should().BeTrue();
        repo.Added.All(x => x.RainMm >= 0).Should().BeTrue();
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
        var temps = Enumerable.Range(0, points).Select(i => 20m + (i % 5)).ToArray();     // 20..24
        var precs = Enumerable.Range(0, points).Select(i => (i % 50 == 0) ? 5m : 0m).ToArray(); // chuva ocasional

        var archive = new OpenMeteoArchiveResponse
        {
            Hourly = new Hourly
            {
                Time = times,
                Temperature_2m = temps,
                Precipitation = precs
            }
        };

        var repo = new CapturingRepo
        {
            // seed: qualquer leitura anterior já serve; não precisa casar com o startUtc exato do simulador
            Last = new SensorReading
            {
                FieldId = fieldId,
                SoilMoisturePercent = 60m,
                MeasuredAtUtc = baseUtc.AddMinutes(-10),
                ReceivedAtUtc = baseUtc.AddMinutes(-10)
            }
        };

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