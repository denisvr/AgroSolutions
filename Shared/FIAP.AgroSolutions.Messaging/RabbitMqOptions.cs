using Microsoft.Extensions.Configuration;
using RabbitMQ.Client;

namespace FIAP.AgroSolutions.Messaging;

public sealed class RabbitMqOptions
{
    public string HostName { get; set; } = "localhost";
    public int Port { get; set; } = 5672;
    public string UserName { get; set; } = "guest";
    public string Password { get; set; } = "guest";

    /// <summary>Waits between attempts to process a message. After the last one, it goes to the dead-letter queue.</summary>
    public TimeSpan[] RetryDelays { get; set; } = [TimeSpan.FromSeconds(1), TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(15)];

    /// <summary>Wait before connecting again when the broker is unavailable.</summary>
    public TimeSpan ReconnectDelay { get; set; } = TimeSpan.FromSeconds(5);

    internal static RabbitMqOptions From(IConfiguration config) =>
        config.GetSection("RabbitMQ").Get<RabbitMqOptions>() ?? new RabbitMqOptions();

    // The workers reconnect by themselves. The automatic recovery of the client
    // does not cover a closed channel, which would stop a consumer silently.
    internal IConnection Connect() => new ConnectionFactory
    {
        HostName = HostName,
        Port = Port,
        UserName = UserName,
        Password = Password,
        DispatchConsumersAsync = true,
        AutomaticRecoveryEnabled = false
    }.CreateConnection();
}
