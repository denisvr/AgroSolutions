using FIAP.AgroSolutions.Messaging.Fields;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using RabbitMQ.Client.Exceptions;
using System.Text.Json;

namespace FIAP.AgroSolutions.Messaging.Tests;

public sealed class DeliveryTests(DeliveryTests.RunningBroker broker)
    : MessagingTestBase(broker.Broker), IClassFixture<DeliveryTests.RunningBroker>
{
    [Fact]
    public async Task An_event_that_no_queue_receives_stays_in_the_outbox()
    {
        await Start(s => s.AddOutboxPublisher<TestDb>(exchange: "", "missing.queue"));

        await Save(new Message("lost?"));

        await Eventually(async () => (await Outbox()).Single().AttemptCount > 0);
        var message = (await Outbox()).Single();
        message.ProcessedAtUtc.Should().BeNull();
        message.LastError.Should().Contain("No queue received");
    }

    [Fact]
    public async Task A_message_that_fails_once_is_tried_again()
    {
        _handler.Failures["flaky"] = 1;
        await Start(PublisherAndConsumer);

        await Save(new Message("flaky"));

        await Eventually(() => _handler.Processed.Contains("flaky"));
        DeadLetters().Should().BeEmpty();
    }

    [Fact]
    public async Task A_message_that_always_fails_is_kept_apart_and_does_not_block_the_next()
    {
        _handler.Failures["broken"] = int.MaxValue;
        await Start(PublisherAndConsumer);

        await Save(new Message("broken"), new Message("next"));

        await Eventually(() => _handler.Processed.Contains("next"));
        var dead = DeadLetters().Should().ContainSingle().Subject;
        dead.Body.Should().Contain("broken");
        dead.Error.Should().Be("InvalidOperationException: broken failed");
    }

    [Fact]
    public async Task A_dead_letter_that_no_queue_receives_is_delivered_again()
    {
        _handler.Failures["broken"] = int.MaxValue;
        await Start(PublisherAndConsumer);
        await Save(new Message("before"));
        await Eventually(() => _handler.Processed.Contains("before"));
        using (var connection = Broker.Connect())
        using (var channel = connection.CreateModel())
        {
            channel.QueueDelete(Topology.DeadLetter(Topology.SensorReadings), ifUnused: false, ifEmpty: false);
        }

        await Save(new Message("broken"));

        var dead = new List<string>();
        await Eventually(() =>
        {
            try
            {
                dead.AddRange(DeadLetters().Select(x => x.Body));
            }
            catch (OperationInterruptedException)
            {
                // Not declared again yet.
            }

            return dead.Count > 0;
        });
        dead.Should().ContainSingle().Which.Should().Contain("broken");
    }

    [Fact]
    public async Task A_message_that_cannot_be_read_is_kept_apart()
    {
        await Start(PublisherAndConsumer);

        await SaveRaw("not json");
        await Save(new Message("next"));

        await Eventually(() => _handler.Processed.Contains("next"));
        DeadLetters().Should().ContainSingle().Which.Body.Should().Be("not json");
    }

    [Fact]
    public async Task Both_services_receive_every_field_even_if_they_start_later()
    {
        var change = new FieldChanged(Guid.NewGuid(), Guid.NewGuid(), Deleted: false);
        await SaveRaw(JsonSerializer.Serialize(change, JsonSerializerOptions.Web));
        await Start(s => s.AddOutboxPublisher<TestDb>(Topology.Fields, routingKey: ""));
        await Eventually(async () => (await Outbox()).All(m => m.ProcessedAtUtc != null));

        Take(Topology.AlertsFields).Should().ContainSingle();
        await Start(s => s.AddKnownFields<TestDb>(Topology.SensorIngestionFields));

        await Eventually(async () => await With(db => new KnownFields<TestDb>(db).IsOwnedByAsync(change.FieldId, change.OwnerUserId, default)));
    }

    [Theory]
    [InlineData(false, true, false)] // created, deleted, and the creation again
    [InlineData(true, false, false)] // deleted first
    [InlineData(false, true, true)]
    public async Task A_deleted_field_stays_deleted_whatever_the_order_of_the_events(params bool[] deleted)
    {
        var (fieldId, owner) = (Guid.NewGuid(), Guid.NewGuid());

        foreach (var change in deleted.Select(d => new FieldChanged(fieldId, owner, d)))
        {
            await With(async db =>
            {
                await new FieldChangedHandler<TestDb>(db).HandleAsync(change, default);
                return true;
            });
        }

        (await With(db => new KnownFields<TestDb>(db).IsOwnedByAsync(fieldId, owner, default))).Should().BeFalse();
    }

    [Fact]
    public async Task The_crop_is_stored_and_updated_and_an_event_without_it_keeps_it()
    {
        var (fieldId, owner) = (Guid.NewGuid(), Guid.NewGuid());
        Task<string?> Handle(string? crop, bool deleted = false) => With(async db =>
        {
            await new FieldChangedHandler<TestDb>(db).HandleAsync(new FieldChanged(fieldId, owner, deleted, crop), default);
            return (await db.Set<KnownField>().SingleAsync(x => x.FieldId == fieldId)).Crop;
        });

        (await Handle("Soja")).Should().Be("Soja");
        (await Handle("Café")).Should().Be("Café");
        (await Handle(null)).Should().Be("Café");
        await Handle(null, deleted: true);
        await Handle("Milho");

        (await With(db => new KnownFields<TestDb>(db).IsOwnedByAsync(fieldId, owner, default))).Should().BeFalse();
    }

    public override async Task InitializeAsync()
    {
        await base.InitializeAsync();
        Broker.DeleteQueues();
    }

    public sealed class RunningBroker : IAsyncLifetime
    {
        public Broker Broker { get; } = new();

        public Task InitializeAsync() => Broker.StartAsync();

        public Task DisposeAsync() => Broker.DisposeAsync().AsTask();
    }
}
