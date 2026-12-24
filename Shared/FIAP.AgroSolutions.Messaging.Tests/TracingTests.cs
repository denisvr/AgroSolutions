using FluentAssertions;
using RabbitMQ.Client;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json;

namespace FIAP.AgroSolutions.Messaging.Tests;

public sealed class TracingTests : MessagingTestBase, IClassFixture<DeliveryTests.RunningBroker>
{
    private const string TestSource = "FIAP.AgroSolutions.Messaging.Tests";

    private static readonly ActivitySource Source = new(TestSource);

    private readonly ConcurrentQueue<Activity> _spans = new();
    private readonly ActivityListener _listener;

    public TracingTests(DeliveryTests.RunningBroker broker) : base(broker.Broker)
    {
        _listener = new ActivityListener
        {
            ShouldListenTo = s => s.Name is TestSource or MessagingTelemetry.SourceName,
            Sample = (ref ActivityCreationOptions<ActivityContext> _) => ActivitySamplingResult.AllDataAndRecorded,
            ActivityStopped = _spans.Enqueue
        };
        ActivitySource.AddActivityListener(_listener);
    }

    [Fact]
    public async Task The_trace_of_the_write_reaches_the_handler()
    {
        await Start(PublisherAndConsumer);

        var write = await SaveInATrace(new Message("traced"));

        await Eventually(() => Spans(write).Count == 3);
        var publish = Spans(write).Single(s => s.Kind == ActivityKind.Producer);
        var process = Spans(write).Single(s => s.Kind == ActivityKind.Consumer);
        publish.ParentSpanId.Should().Be(write.SpanId);
        process.ParentSpanId.Should().Be(publish.SpanId);
        process.Status.Should().Be(ActivityStatusCode.Unset);
        _handler.Traces["traced"].Should().Be(write.TraceId);
    }

    [Fact]
    public async Task The_outbox_keeps_the_trace_of_the_write_and_none_outside_a_trace()
    {
        await Save(new Message("untraced"));
        var write = await SaveInATrace(new Message("traced"));

        // Read inside another trace: a stored null must stay null.
        using var reader = Source.StartActivity("read");
        var messages = await Outbox();

        messages.Single(m => m.Payload.Contains("untraced")).TraceParent.Should().BeNull();
        messages.Single(m => m.Payload.Contains("\"traced\"")).TraceParent.Should().Be(write.Id);
    }

    [Fact]
    public async Task A_message_without_a_readable_trace_header_is_still_processed()
    {
        await Start(PublisherAndConsumer);
        await Save(new Message("old row"));
        await Eventually(() => _handler.Processed.Contains("old row"));

        Publish("no header", null);
        Publish("garbage", Encoding.UTF8.GetBytes("not-a-traceparent"));
        Publish("number", 42);

        await Eventually(() => _handler.Processed.Length == 4);
        DeadLetters().Should().BeEmpty();
    }

    [Fact]
    public async Task A_dead_letter_marks_the_processing_span_as_an_error()
    {
        _handler.Failures["broken"] = int.MaxValue;
        await Start(PublisherAndConsumer);

        var write = await SaveInATrace(new Message("broken"));

        await Eventually(() => Spans(write).Any(s => s.Kind == ActivityKind.Consumer));
        var process = Spans(write).Single(s => s.Kind == ActivityKind.Consumer);
        process.Status.Should().Be(ActivityStatusCode.Error);
        process.GetTagItem("error.type").Should().Be(typeof(InvalidOperationException).FullName);
        process.TagObjects.Select(t => $"{t.Value}").Should().NotContain(v => v.Contains("broken"));
    }

    [Fact]
    public async Task A_batch_keeps_its_spans_open_until_confirmed_and_gives_each_its_own_parent()
    {
        var first = await SaveInATrace(new Message("first"));
        await Save(new Message("untraced"));
        var last = await SaveInATrace(new Message("last"));
        var ids = (await Outbox()).OrderBy(m => m.OccurredAtUtc).Select(m => m.Id.ToString()).ToList();

        await Start(PublisherAndConsumer); // All three are waiting, so they go in one batch.

        // Both: a message can be processed before the confirmation that ends its publication span.
        await Eventually(() => ids.All(id =>
            Span(ActivityKind.Producer, id) is not null && Span(ActivityKind.Consumer, id) is not null));
        var published = ids.Select(id => Span(ActivityKind.Producer, id)!).ToList();
        published.Select(p => p.ParentSpanId).Should().Equal(first.SpanId, default, last.SpanId);
        ids.Select(id => Span(ActivityKind.Consumer, id)!.ParentSpanId).Should().Equal(published.Select(p => p.SpanId));
        // None ended before the whole batch was sent, and so before it was confirmed.
        published.Min(p => p.StartTimeUtc + p.Duration).Should().BeOnOrAfter(published.Max(p => p.StartTimeUtc));
    }

    [Fact]
    public async Task A_publication_that_no_queue_receives_is_marked_as_an_error()
    {
        await Start(s => s.AddOutboxPublisher<TestDb>(exchange: "", "missing.queue"));

        var write = await SaveInATrace(new Message("lost"));

        await Eventually(() => Spans(write).Any(s => s.Kind == ActivityKind.Producer));
        var publish = Spans(write).First(s => s.Kind == ActivityKind.Producer);
        publish.Status.Should().Be(ActivityStatusCode.Error);
        publish.StatusDescription.Should().BeNull();
        publish.GetTagItem("error.type").Should().Be(typeof(InvalidOperationException).FullName);
    }

    public override async Task InitializeAsync()
    {
        await base.InitializeAsync();
        Broker.DeleteQueues();
    }

    public override async Task DisposeAsync()
    {
        await base.DisposeAsync();
        _listener.Dispose();
    }

    private async Task<Activity> SaveInATrace(Message message)
    {
        var write = Source.StartActivity("write")!;
        await Save(message);
        write.Stop();
        return write;
    }

    private Activity? Span(ActivityKind kind, string messageId) =>
        _spans.FirstOrDefault(s => s.Kind == kind && (string?)s.GetTagItem("messaging.message.id") == messageId);

    private List<Activity> Spans(Activity write) => [.. _spans.Where(s => s.TraceId == write.TraceId)];

    private void Publish(string name, object? traceparent)
    {
        using var connection = Broker.Connect();
        using var channel = connection.CreateModel();
        var properties = channel.CreateBasicProperties();
        if (traceparent is not null)
        {
            properties.Headers = new Dictionary<string, object> { ["traceparent"] = traceparent };
        }

        channel.BasicPublish("", Topology.SensorReadings, properties,
            JsonSerializer.SerializeToUtf8Bytes(new Message(name), JsonSerializerOptions.Web));
    }
}
