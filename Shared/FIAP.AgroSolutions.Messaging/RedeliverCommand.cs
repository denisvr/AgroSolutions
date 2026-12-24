using Microsoft.Extensions.Configuration;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;

namespace FIAP.AgroSolutions.Messaging;

/// <summary>
/// "redeliver &lt;queue&gt;": moves the messages of a dead-letter queue back to their queue. A command of
/// the API images instead of an endpoint, because there is no administrator role to protect one.
/// </summary>
public static class RedeliverCommand
{
    private const string Name = "redeliver";

    /// <returns>True when the arguments were this command: it has run, and the API must not start.</returns>
    public static bool TryRun(string[] args, IConfiguration config)
    {
        if (Run(args, RabbitMqOptions.From(config), Console.Out) is not { } exitCode)
        {
            return false;
        }

        Environment.ExitCode = exitCode;
        return true;
    }

    /// <returns>The exit code, or null when the arguments are not this command.</returns>
    public static int? Run(string[] args, RabbitMqOptions options, TextWriter output)
    {
        if (args is not [Name, ..])
        {
            return null;
        }

        if (args is not [_, var queue] || !Topology.Queues.Contains(queue))
        {
            output.WriteLine($"Usage: {Name} <queue>. The queues are: {string.Join(", ", Topology.Queues)}.");
            return 1;
        }

        var moved = MoveBack(options, queue);
        output.WriteLine($"Moved {moved} message(s) from {Topology.DeadLetter(queue)} to {queue}.");
        return 0;
    }

    private static int MoveBack(RabbitMqOptions options, string queue)
    {
        using var connection = options.Connect();
        using var channel = connection.CreateModel();
        channel.ConfirmSelect();
        Topology.Declare(channel);

        // The broker confirms even a message that no queue received, but returns it first.
        var returned = false;
        channel.BasicReturn += (_, _) => returned = true;

        // Only what is there now: a message that fails again comes back, and must not be moved twice.
        var waiting = channel.MessageCount(Topology.DeadLetter(queue));
        var moved = 0;
        while (moved < waiting && channel.BasicGet(Topology.DeadLetter(queue), autoAck: false) is { } message)
        {
            var properties = message.BasicProperties;
            properties.Persistent = true;
            properties.Headers?.Remove("x-error");
            properties.Headers?.Remove("x-failed-at");

            channel.BasicPublish(exchange: "", queue, mandatory: true, properties, message.Body);
            channel.WaitForConfirmsOrDie(TimeSpan.FromSeconds(10));
            if (returned)
            {
                throw new InvalidOperationException($"{queue} did not receive the message.");
            }

            // Only now: a failure above leaves the message in the dead-letter queue.
            channel.BasicAck(message.DeliveryTag, multiple: false);
            moved++;
        }

        return moved;
    }
}
