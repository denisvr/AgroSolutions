using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;
using System.Diagnostics;
using System.Text.Json;

namespace FIAP.AgroSolutions.Messaging;

/// <summary>Processes one message. It can receive the same message again, so it must be safe to repeat.</summary>
public interface IMessageHandler<in TMessage>
{
    Task HandleAsync(TMessage message, CancellationToken ct);
}

/// <summary>
/// Delivers the messages of a queue to a handler, one at a time and in order. A message that
/// keeps failing goes to the dead-letter queue, so it is neither lost nor in the way of the others.
/// </summary>
public sealed class QueueConsumer<TMessage>(
    string queue, RabbitMqOptions options, IServiceScopeFactory scopes, ILogger<QueueConsumer<TMessage>> logger)
    : BackgroundService
    where TMessage : class
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await ConsumeUntilDisconnectedAsync(stoppingToken);
                logger.LogWarning("Consumer of {Queue} was disconnected. Reconnecting.", queue);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Consumer of {Queue} failed. Trying again in {Delay}.", queue, options.ReconnectDelay);
            }

            await Task.Delay(options.ReconnectDelay, stoppingToken).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
    }

    private async Task ConsumeUntilDisconnectedAsync(CancellationToken ct)
    {
        using var connection = options.Connect();
        using var channel = connection.CreateModel();
        channel.ConfirmSelect();
        channel.BasicQos(prefetchSize: 0, prefetchCount: 10, global: false);
        Topology.Declare(channel);

        var disconnected = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        channel.ModelShutdown += (_, _) => disconnected.TrySetResult();

        var consumer = new AsyncEventingBasicConsumer(channel);
        consumer.ConsumerCancelled += (_, _) =>
        {
            disconnected.TrySetResult();
            return Task.CompletedTask;
        };
        consumer.Received += (_, delivery) => ReceiveAsync(channel, delivery, ct);

        channel.BasicConsume(queue, autoAck: false, consumer);
        logger.LogInformation("Consuming {Queue}.", queue);

        await disconnected.Task.WaitAsync(ct);
    }

    private async Task ReceiveAsync(IModel channel, BasicDeliverEventArgs delivery, CancellationToken ct)
    {
        // The client reuses the buffer once this method first awaits.
        var body = delivery.Body.ToArray();

        // Covers every attempt and, if they all fail, the move to the dead-letter queue.
        using var activity = MessagingTelemetry.Start("process", ActivityKind.Consumer, queue,
            MessagingTelemetry.ReadHeader(delivery.BasicProperties.Headers));
        activity?.SetTag("messaging.message.id", delivery.BasicProperties.MessageId);

        try
        {
            var failure = await ProcessAsync(body, ct);
            if (failure is not null)
            {
                // Only the type: the message of an exception may quote the payload.
                activity?.SetStatus(ActivityStatusCode.Error);
                activity?.SetTag("error.type", failure.GetType().FullName);
                MoveToDeadLetter(channel, body, failure);
            }

            channel.BasicAck(delivery.DeliveryTag, multiple: false);
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested)
        {
            // Not acknowledged: the broker delivers it again when the service returns.
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not acknowledge a message of {Queue}. It will be delivered again.", queue);
            channel.Abort();
        }
    }

    /// <returns>Null on success, or the failure that sends the message to the dead-letter queue.</returns>
    private async Task<Exception?> ProcessAsync(byte[] body, CancellationToken ct)
    {
        TMessage message;
        try
        {
            message = JsonSerializer.Deserialize<TMessage>(body, JsonSerializerOptions.Web)
                ?? throw new JsonException("The message is empty.");
        }
        catch (JsonException ex)
        {
            return ex; // Trying again would not help.
        }

        for (var attempt = 0; ; attempt++)
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<IMessageHandler<TMessage>>().HandleAsync(message, ct);
                return null;
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                if (attempt == options.RetryDelays.Length)
                {
                    return ex;
                }

                logger.LogWarning(ex, "Attempt {Attempt} to process a message of {Queue} failed.", attempt + 1, queue);
                await Task.Delay(options.RetryDelays[attempt], ct);
            }
        }
    }

    private void MoveToDeadLetter(IModel channel, byte[] body, Exception failure)
    {
        logger.LogError(failure, "Moving a message of {Queue} to {DeadLetter}.", queue, Topology.DeadLetter(queue));

        var properties = channel.CreateBasicProperties();
        properties.Persistent = true;
        properties.Headers = new Dictionary<string, object>
        {
            ["x-error"] = $"{failure.GetType().Name}: {failure.Message}",
            ["x-failed-at"] = DateTime.UtcNow.ToString("O")
        };

        // The broker confirms even a message that no queue received, but returns it first.
        var returned = false;
        EventHandler<BasicReturnEventArgs> onReturn = (_, _) => returned = true;
        channel.BasicReturn += onReturn;
        try
        {
            channel.BasicPublish(exchange: "", Topology.DeadLetter(queue), mandatory: true, properties, body);
            channel.WaitForConfirmsOrDie(TimeSpan.FromSeconds(10));
        }
        finally
        {
            channel.BasicReturn -= onReturn;
        }

        // Throwing leaves the message unacknowledged. Reconnecting declares the queue again.
        if (returned)
        {
            throw new InvalidOperationException($"{Topology.DeadLetter(queue)} did not receive the message.");
        }
    }
}
