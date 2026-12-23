using FluentAssertions;

namespace FIAP.AgroSolutions.Messaging.Tests;

public sealed class BrokerOutageTests() : MessagingTestBase(new Broker())
{
    [Fact]
    public async Task Events_wait_for_the_broker_and_are_then_delivered()
    {
        await Save(new Message("first"), new Message("second"));
        await Start(PublisherAndConsumer); // The broker is not running yet.
        await Task.Delay(500);
        (await Outbox()).Should().OnlyContain(m => m.ProcessedAtUtc == null);

        await Broker.StartAsync();

        await Eventually(() => _handler.Processed.SequenceEqual(["first", "second"]));
        await Eventually(async () => (await Outbox()).All(m => m.ProcessedAtUtc != null));
    }

    [Fact]
    public async Task Publisher_and_consumer_reconnect_when_the_broker_restarts()
    {
        await Broker.StartAsync();
        await Start(PublisherAndConsumer);
        await Save(new Message("before"));
        await Eventually(() => _handler.Processed.Contains("before"));

        await Broker.StopAsync();
        await Save(new Message("after"));
        await Broker.StartAsync();

        await Eventually(() => _handler.Processed.Contains("after"));
    }

    public override async Task DisposeAsync()
    {
        await base.DisposeAsync();
        await Broker.DisposeAsync();
    }
}
