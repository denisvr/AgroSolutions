using FluentAssertions;
using RabbitMQ.Client;
using System.Net;
using System.Net.Sockets;
using Testcontainers.RabbitMq;

namespace FIAP.AgroSolutions.Messaging.Tests;

/// <summary>A real RabbitMQ in a container, so these tests need Docker. The port survives a restart.</summary>
public sealed class Broker : IAsyncDisposable
{
    private readonly RabbitMqContainer _container;

    public Broker() => _container = new RabbitMqBuilder("rabbitmq:3-management")
        .WithUsername("guest").WithPassword("guest").WithPortBinding(Port, 5672).Build();

    public int Port { get; } = FreePort();

    public Task StartAsync() => _container.StartAsync();

    public Task StopAsync() => _container.StopAsync();

    public IConnection Connect() => new ConnectionFactory { HostName = "127.0.0.1", Port = Port }.CreateConnection();

    public void DeleteQueues()
    {
        using var connection = Connect();
        using var channel = connection.CreateModel();
        foreach (var queue in new[] { Topology.SensorReadings, Topology.SensorIngestionFields, Topology.AlertsFields })
        {
            channel.QueueDelete(queue);
            channel.QueueDelete(Topology.DeadLetter(queue));
        }
    }

    /// <summary>Runs rabbitmqctl inside the container.</summary>
    public async Task Control(params string[] arguments)
    {
        var result = await _container.ExecAsync(["rabbitmqctl", .. arguments]);
        result.ExitCode.Should().Be(0, result.Stderr);
    }

    private static int FreePort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    public ValueTask DisposeAsync() => _container.DisposeAsync();
}
