using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using RabbitMQ.Client;
using System.Diagnostics;
using System.Text;

namespace FIAP.AgroSolutions.Messaging.Outbox;

/// <summary>
/// Publishes the events waiting in the outbox. An event is marked as processed only after the
/// broker confirms it, so a failure can repeat an event but never lose it.
/// </summary>
public sealed class OutboxPublisher<TDbContext>(
    string exchange, string routingKey, RabbitMqOptions options, IServiceScopeFactory scopes,
    ILogger<OutboxPublisher<TDbContext>> logger)
    : BackgroundService
    where TDbContext : DbContext
{
    private const int BatchSize = 50;
    private static readonly TimeSpan IdleDelay = TimeSpan.FromSeconds(1);
    private static readonly TimeSpan ConfirmTimeout = TimeSpan.FromSeconds(10);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await PublishUntilFailureAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Could not publish. Events wait in the outbox. Trying again in {Delay}.", options.ReconnectDelay);
            }

            await Task.Delay(options.ReconnectDelay, stoppingToken).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
    }

    private async Task PublishUntilFailureAsync(CancellationToken ct)
    {
        using var connection = options.Connect();
        using var channel = connection.CreateModel();
        channel.ConfirmSelect();
        Topology.Declare(channel);

        // The broker confirms even a message that no queue received, but returns it first.
        var returned = false;
        channel.BasicReturn += (_, _) => returned = true;

        while (true)
        {
            await using (var scope = scopes.CreateAsyncScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<TDbContext>();
                var pending = await db.Set<OutboxMessage>()
                    .Where(x => x.ProcessedAtUtc == null)
                    .OrderBy(x => x.OccurredAtUtc)
                    .Take(BatchSize)
                    .ToListAsync(ct);

                if (pending.Count > 0)
                {
                    try
                    {
                        PublishAndConfirm(channel, pending, () => returned);
                        pending.ForEach(x => { x.ProcessedAtUtc = DateTime.UtcNow; x.LastError = null; });
                    }
                    catch (Exception ex)
                    {
                        var error = ex.Message.Length > 1000 ? ex.Message[..1000] : ex.Message;
                        pending.ForEach(x => { x.AttemptCount++; x.LastError = error; });
                        await db.SaveChangesAsync(ct);
                        throw;
                    }

                    // Published already, so save it even when the service is stopping.
                    await db.SaveChangesAsync(CancellationToken.None);
                }

                if (pending.Count == BatchSize)
                {
                    continue;
                }
            }

            await Task.Delay(IdleDelay, ct);
        }
    }

    /// <param name="returned">Whether the broker gave back a message of the batch.</param>
    private void PublishAndConfirm(IModel channel, List<OutboxMessage> messages, Func<bool> returned)
    {
        // The span of each message stays open until the broker confirms the batch.
        var ambient = Activity.Current;
        var spans = new List<Activity>(messages.Count);
        try
        {
            foreach (var message in messages)
            {
                var properties = channel.CreateBasicProperties();
                properties.Persistent = true;
                properties.MessageId = message.Id.ToString();
                properties.Type = message.Type;

                // Otherwise the open span of the previous message would be the parent of one without a stored trace.
                Activity.Current = null;
                var activity = MessagingTelemetry.Start("publish", ActivityKind.Producer,
                    exchange.Length > 0 ? exchange : routingKey, message.TraceParent);
                if (activity is not null)
                {
                    activity.SetTag("messaging.message.id", properties.MessageId);
                    spans.Add(activity);
                }

                // Without anyone listening there is no span, and the stored trace is passed on as it is.
                if ((activity?.Id ?? message.TraceParent) is { } traceParent)
                {
                    properties.Headers = new Dictionary<string, object> { [MessagingTelemetry.Header] = traceParent };
                }

                channel.BasicPublish(exchange, routingKey, mandatory: true, properties, Encoding.UTF8.GetBytes(message.Payload));
            }

            channel.WaitForConfirmsOrDie(ConfirmTimeout);
            if (returned())
            {
                throw new InvalidOperationException("No queue received the event.");
            }
        }
        catch (Exception ex)
        {
            foreach (var span in spans)
            {
                span.SetStatus(ActivityStatusCode.Error);
                span.SetTag("error.type", ex.GetType().FullName);
            }

            throw;
        }
        finally
        {
            spans.ForEach(span => span.Dispose());
            Activity.Current = ambient;
        }
    }
}
