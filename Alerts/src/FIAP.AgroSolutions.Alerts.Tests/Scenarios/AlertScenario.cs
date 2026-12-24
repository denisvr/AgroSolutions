using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;
using FIAP.AgroSolutions.Alerts.Infrastructure.Consumers;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence.Seed;
using FIAP.AgroSolutions.Alerts.Infrastructure.Queries;
using FIAP.AgroSolutions.Alerts.Infrastructure.Repositories;
using FIAP.AgroSolutions.Alerts.Tests.TestCommon.Db;
using FIAP.AgroSolutions.Messaging.Fields;

namespace FIAP.AgroSolutions.Alerts.Tests.Scenarios;

/// <summary>
/// One field evaluated by the real engine, repositories and seeded rules on SQLite.
/// Times are hours after an arbitrary start. Each reading uses a new context, as the consumer does.
/// </summary>
public sealed class AlertScenario : IAsyncDisposable
{
    private static readonly DateTime Start = new(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc);
    private readonly SqliteInMemoryDb _db = new();

    public Guid FieldId { get; } = Guid.NewGuid();

    public static DateTime At(double hours) => Start.AddHours(hours);

    public static async Task<AlertScenario> CreateAsync()
    {
        var scenario = new AlertScenario();
        await using var ctx = scenario.Context();
        await RulesSeeder.SeedAsync(ctx);
        return scenario;
    }

    public AlertsDbContext Context() => AlertsDbContextFactory.Create(_db.Connection);

    /// <summary>Tells the service the crop of the field, the way the queue does.</summary>
    public async Task SetCrop(string crop)
    {
        await using var ctx = Context();
        await new FieldChangedHandler<AlertsDbContext>(ctx)
            .HandleAsync(new FieldChanged(FieldId, Guid.NewGuid(), Deleted: false, crop), CancellationToken.None);
    }

    public async Task Read(double hour, decimal soil = 55m, decimal temp = 26m, decimal rain = 0m, Guid? fieldId = null,
        bool saveFails = false, double? receivedHour = null, Guid? readingId = null)
    {
        await using var ctx = Context();
        var engine = new AlertEngineService(new FieldStateRepository(ctx), new AlertRepository(ctx),
            new AlertRuleRepository(ctx), new ReadingsQuery(ctx), saveFails ? new FailingSave() : ctx);

        await engine.ProcessAsync(new SensorReadingReceivedEvent
        {
            EventType = "SensorReadingReceived",
            ReadingId = readingId ?? Guid.NewGuid(),
            FieldId = fieldId ?? FieldId,
            SoilMoisturePercent = soil,
            TemperatureC = temp,
            RainMm = rain,
            MeasuredAtUtc = At(hour),
            ReceivedAtUtc = receivedHour is { } received ? At(received) : At(hour).AddSeconds(1)
        }, CancellationToken.None);
    }

    /// <summary>Tells the service that the field exists, or was deleted, the way the queue does.</summary>
    public async Task Announce(bool deleted = false)
    {
        await using var ctx = Context();
        await new FieldChangedHandler<AlertsDbContext>(ctx)
            .HandleAsync(new FieldChanged(FieldId, Guid.NewGuid(), deleted), CancellationToken.None);
    }

    /// <summary>The periodic check of silent sensors, with the server clock at the given hour.</summary>
    public async Task CheckSilence(double hour)
    {
        await using var ctx = Context();
        await new SilentSensorService(new FieldStateRepository(ctx), new AlertRepository(ctx),
            new AlertRuleRepository(ctx), ctx).CheckAsync(At(hour), CancellationToken.None);
    }

    /// <summary>One reading per step, both ends included.</summary>
    public async Task ReadEvery(double step, double from, double to, decimal soil = 55m, decimal temp = 26m, decimal rain = 0m)
    {
        for (var hour = from; hour <= to; hour += step)
        {
            await Read(hour, soil, temp, rain);
        }
    }

    public async Task<List<Alert>> Alerts(AlertType type, AlertSeverity severity = AlertSeverity.Warning)
    {
        await using var ctx = Context();
        var all = await new AlertRepository(ctx).GetByFieldAsync(FieldId, CancellationToken.None);
        return all.Where(a => a.Type == type && a.Severity == severity).OrderBy(a => a.TriggeredAtUtc).ToList();
    }

    public async Task<List<Alert>> AllAlerts()
    {
        await using var ctx = Context();
        return await new AlertRepository(ctx).GetByFieldAsync(FieldId, CancellationToken.None);
    }

    public async Task ResolveByHand(Guid alertId, double hour)
    {
        await using var ctx = Context();
        await new AlertRepository(ctx).ResolveAsync(alertId, At(hour), CancellationToken.None);
    }

    /// <summary>Delivers the event of a simulation that cleared the field, the way the queue does.</summary>
    public async Task Clear(DateTime? clearedAtUtc)
    {
        await using var ctx = Context();
        var states = new FieldStateRepository(ctx);
        var engine = new AlertEngineService(states, new AlertRepository(ctx),
            new AlertRuleRepository(ctx), new ReadingsQuery(ctx), ctx);

        await new SensorReadingHandler(engine, states).HandleAsync(new SensorReadingReceivedEvent
        {
            EventType = "SensorReadingsCleared",
            FieldId = FieldId,
            ClearedAtUtc = clearedAtUtc
        }, CancellationToken.None);
    }

    public async Task<RuleStateResponse> State(string ruleKey)
    {
        await using var ctx = Context();
        var service = new RuleEngineQueryService(new AlertRuleRepository(ctx), new FieldStateRepository(ctx),
            new AlertRepository(ctx), new ReadingsQuery(ctx));
        return (await service.GetFieldStateAsync(FieldId, CancellationToken.None)).Single(x => x.RuleKey == ruleKey);
    }

    public ValueTask DisposeAsync() => _db.DisposeAsync();

    private sealed class FailingSave : IUnitOfWork
    {
        public Task<int> SaveChangesAsync(CancellationToken ct) => throw new InvalidOperationException("The database is down.");
    }
}
