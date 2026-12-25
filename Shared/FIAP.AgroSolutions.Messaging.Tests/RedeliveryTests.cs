using FluentAssertions;
using RabbitMQ.Client;
using System.Text;

namespace FIAP.AgroSolutions.Messaging.Tests;

public sealed class RedeliveryTests(DeliveryTests.RunningBroker broker)
    : MessagingTestBase(broker.Broker), IClassFixture<DeliveryTests.RunningBroker>
{
    private static readonly string Dead = Topology.DeadLetter(Topology.SensorReadings);

    private readonly StringWriter _output = new();

    [Fact]
    public async Task Dead_letters_go_back_to_their_queue_without_the_failure_headers()
    {
        PutInDeadQueue("one", "two");

        Redeliver(Topology.SensorReadings).Should().Be(0);

        _output.ToString().Should().Contain("2 message(s)");
        Count(Dead).Should().Be(0);
        using var connection = Broker.Connect();
        using var channel = connection.CreateModel();
        var first = channel.BasicGet(Topology.SensorReadings, autoAck: true);
        Encoding.UTF8.GetString(first.Body.Span).Should().Be("one");
        first.BasicProperties.Persistent.Should().BeTrue();
        first.BasicProperties.Headers.Should().ContainKey("kept").And.NotContainKeys("x-error", "x-failed-at");
        Take(Topology.SensorReadings).Select(m => m.Body).Should().Equal("two");
        await Task.CompletedTask;
    }

    [Fact]
    public async Task A_message_that_fails_again_returns_to_the_dead_queue_and_the_command_ends()
    {
        _handler.Failures["broken"] = int.MaxValue;
        await Start(PublisherAndConsumer);
        await Save(new Message("broken"));
        await Eventually(() => Count(Dead) == 1);
        var failuresLeft = _handler.Failures["broken"];

        Redeliver(Topology.SensorReadings).Should().Be(0);

        _output.ToString().Should().Contain("1 message(s)");
        // Três tentativas outra vez, e uma só cópia de volta.
        await Eventually(() => _handler.Failures["broken"] == failuresLeft - 3 && Count(Dead) == 1);
        await Task.Delay(500);
        Count(Dead).Should().Be(1);
        _handler.Failures["broken"].Should().Be(failuresLeft - 3);
    }

    [Fact]
    public async Task A_message_the_queue_refuses_stays_in_the_dead_queue()
    {
        PutInDeadQueue("kept");
        await Broker.Control("set_policy", "full", "^sensor\\.readings$",
            """{"max-length":0,"overflow":"reject-publish"}""", "--apply-to", "queues");
        try
        {
            var redeliver = () => Redeliver(Topology.SensorReadings);

            redeliver.Should().Throw<IOException>();

            await Eventually(() => Count(Dead) == 1);
        }
        finally
        {
            await Broker.Control("clear_policy", "full");
        }
    }

    [Theory]
    [InlineData("redeliver")]
    [InlineData("redeliver", "sensor.reading")]
    [InlineData("redeliver", "sensor.readings.dead")]
    public void An_unknown_queue_lists_the_valid_ones(params string[] args)
    {
        RedeliverCommand.Run(args, Options, _output).Should().Be(1);

        _output.ToString().Should().ContainAll(
            Topology.SensorReadings, Topology.SensorIngestionFields, Topology.AlertsFields);
    }

    [Fact]
    public void Other_arguments_are_not_this_command()
    {
        RedeliverCommand.Run([], Options, _output).Should().BeNull();
        RedeliverCommand.Run(["--urls=http://localhost:1"], Options, _output).Should().BeNull();
    }

    public override async Task InitializeAsync()
    {
        await base.InitializeAsync();
        Broker.DeleteQueues();

        // Empty, but there: a test may count the dead letters before the consumer declares the queue.
        using var connection = Broker.Connect();
        using var channel = connection.CreateModel();
        channel.QueueDeclare(Dead, durable: true, exclusive: false, autoDelete: false);
    }

    private RabbitMqOptions Options => new() { HostName = "127.0.0.1", Port = Broker.Port };

    private int? Redeliver(string queue) => RedeliverCommand.Run(["redeliver", queue], Options, _output);

    private void PutInDeadQueue(params string[] bodies)
    {
        using var connection = Broker.Connect();
        using var channel = connection.CreateModel();
        channel.ConfirmSelect();
        channel.QueueDeclare(Dead, durable: true, exclusive: false, autoDelete: false);
        foreach (var body in bodies)
        {
            var properties = channel.CreateBasicProperties();
            properties.Headers = new Dictionary<string, object>
            {
                ["x-error"] = "boom",
                ["x-failed-at"] = "then",
                ["kept"] = "yes"
            };
            channel.BasicPublish("", Dead, properties, Encoding.UTF8.GetBytes(body));
        }

        channel.WaitForConfirmsOrDie(TimeSpan.FromSeconds(10));
    }

    private uint Count(string queue)
    {
        using var connection = Broker.Connect();
        using var channel = connection.CreateModel();
        return channel.MessageCount(queue);
    }
}
