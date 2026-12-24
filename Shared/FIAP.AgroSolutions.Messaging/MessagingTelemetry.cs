using System.Diagnostics;
using System.Text;

namespace FIAP.AgroSolutions.Messaging;

/// <summary>The spans of the messages: one when an event is published and one when it is processed.</summary>
public static class MessagingTelemetry
{
    public const string SourceName = "FIAP.AgroSolutions.Messaging";

    /// <summary>W3C header that carries the trace with a message.</summary>
    internal const string Header = "traceparent";

    private static readonly ActivitySource Source = new(SourceName);

    /// <returns>The current trace in W3C format, or null when there is none.</returns>
    internal static string? CurrentTraceParent() =>
        Activity.Current is { IdFormat: ActivityIdFormat.W3C } activity ? activity.Id : null;

    /// <param name="operation">"publish" or "process".</param>
    /// <param name="traceParent">Parent of the span. Missing or malformed, the span starts its own trace.</param>
    internal static Activity? Start(string operation, ActivityKind kind, string destination, string? traceParent)
    {
        ActivityContext.TryParse(traceParent, traceState: null, out var parent);

        var activity = Source.StartActivity($"{operation} {destination}", kind, parent);
        // Never the payload or anything taken from it.
        activity?.SetTag("messaging.system.name", "rabbitmq");
        activity?.SetTag("messaging.operation.name", operation);
        activity?.SetTag("messaging.destination.name", destination);
        return activity;
    }

    /// <summary>The trace header of a delivered message, which the client gives as bytes.</summary>
    internal static string? ReadHeader(IDictionary<string, object>? headers) =>
        headers is not null && headers.TryGetValue(Header, out var value) && value is byte[] bytes
            ? Encoding.UTF8.GetString(bytes)
            : null;
}
