using FIAP.AgroSolutions.Messaging.Fields;
using FIAP.AgroSolutions.Messaging.Outbox;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace FIAP.AgroSolutions.Messaging.Tests;

public abstract class MessagingTestBase(Broker broker) : IAsyncLifetime
{
    // A file, because the workers and the test use it at the same time and each needs its own connection.
    private readonly string _file = Path.Combine(Path.GetTempPath(), $"messaging-{Guid.NewGuid():N}.db");
    private string Database => $"Data Source={_file};Pooling=False";

    private readonly List<IHost> _hosts = [];

    protected readonly RecordingHandler _handler = new();
    protected Broker Broker => broker;

    protected static void PublisherAndConsumer(IServiceCollection services) => services
        .AddOutboxPublisher<TestDb>(exchange: "", Topology.SensorReadings)
        .AddQueueConsumer<Message, RecordingHandler>(Topology.SensorReadings);

    protected async Task Start(Action<IServiceCollection> configure)
    {
        var builder = Host.CreateApplicationBuilder();
        builder.Logging.ClearProviders();
        builder.Services.AddSingleton(new RabbitMqOptions
        {
            HostName = "127.0.0.1",
            Port = Broker.Port,
            RetryDelays = [TimeSpan.FromMilliseconds(50), TimeSpan.FromMilliseconds(50)],
            ReconnectDelay = TimeSpan.FromMilliseconds(200)
        });
        builder.Services.AddDbContext<TestDb>(o => o.UseSqlite(Database));
        configure(builder.Services);
        builder.Services.AddSingleton<IMessageHandler<Message>>(_handler);

        var host = builder.Build();
        _hosts.Add(host);
        await host.StartAsync();
    }

    protected Task Save(params Message[] messages) =>
        SaveRaw([.. messages.Select(m => JsonSerializer.Serialize(m, JsonSerializerOptions.Web))]);

    protected Task SaveRaw(params string[] payloads) => With(async db =>
    {
        foreach (var payload in payloads)
        {
            db.Add(new OutboxMessage { Type = "Test", Payload = payload });
            await Task.Delay(2); // Distinct times, so the order is defined.
        }

        return await db.SaveChangesAsync();
    });

    protected Task<List<OutboxMessage>> Outbox() => With(db => db.Set<OutboxMessage>().AsNoTracking().ToListAsync());

    protected async Task<T> With<T>(Func<TestDb, Task<T>> action)
    {
        await using var db = new TestDb(new DbContextOptionsBuilder<TestDb>().UseSqlite(Database).Options);
        return await action(db);
    }

    protected List<(string Body, string Error)> DeadLetters() => Take(Topology.DeadLetter(Topology.SensorReadings));

    protected List<(string Body, string Error)> Take(string queue)
    {
        using var connection = Broker.Connect();
        using var channel = connection.CreateModel();
        var messages = new List<(string, string)>();
        while (channel.BasicGet(queue, autoAck: true) is { } m)
        {
            object? error = null;
            m.BasicProperties.Headers?.TryGetValue("x-error", out error);
            messages.Add((Encoding.UTF8.GetString(m.Body.Span), error is byte[] b ? Encoding.UTF8.GetString(b) : ""));
        }

        return messages;
    }

    protected static Task Eventually(Func<bool> condition) => Eventually(() => Task.FromResult(condition()));

    protected static async Task Eventually(Func<Task<bool>> condition)
    {
        var deadline = DateTime.UtcNow.AddSeconds(30);
        while (!await condition())
        {
            if (DateTime.UtcNow > deadline)
            {
                throw new TimeoutException("The expected result did not happen in 30 seconds.");
            }

            await Task.Delay(50);
        }
    }

    public virtual Task InitializeAsync() => With(db => db.Database.EnsureCreatedAsync());

    public virtual async Task DisposeAsync()
    {
        foreach (var host in _hosts)
        {
            await host.StopAsync();
            host.Dispose();
        }

        await With(db => db.Database.EnsureDeletedAsync());
    }

    public sealed record Message(string Name);

    protected sealed class RecordingHandler : IMessageHandler<Message>
    {
        private readonly List<string> _processed = [];
        public Dictionary<string, int> Failures { get; } = [];
        public ConcurrentDictionary<string, ActivityTraceId?> Traces { get; } = new();
        public string[] Processed { get { lock (_processed) { return [.. _processed]; } } }

        public Task HandleAsync(Message message, CancellationToken ct)
        {
            if (Failures.GetValueOrDefault(message.Name) > 0)
            {
                Failures[message.Name]--;
                throw new InvalidOperationException($"{message.Name} failed");
            }

            Traces[message.Name] = Activity.Current?.TraceId;
            lock (_processed) { _processed.Add(message.Name); }
            return Task.CompletedTask;
        }
    }

    protected sealed class TestDb(DbContextOptions<TestDb> options) : DbContext(options)
    {
        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            OutboxMessage.Configure(modelBuilder);
            KnownField.Configure(modelBuilder);
        }
    }
}
