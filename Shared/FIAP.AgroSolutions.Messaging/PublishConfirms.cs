using RabbitMQ.Client;

namespace FIAP.AgroSolutions.Messaging;

/// <summary>
/// Waits until the broker has taken what a channel published. After a failure, discard the channel.
/// </summary>
internal sealed class PublishConfirms
{
    private readonly IModel _channel;
    private volatile bool _refused;
    private volatile bool _returned;

    public PublishConfirms(IModel channel)
    {
        _channel = channel;

        // RabbitMQ.Client 6.8.1 wakes who waits before it records that the answer was a refusal, so
        // WaitForConfirmsOrDie sometimes takes a refusal for a confirmation. This event comes before both.
        channel.BasicNacks += (_, _) => _refused = true;

        // The broker confirms even a message that no queue received, but returns it first.
        channel.BasicReturn += (_, _) => _returned = true;

        channel.ConfirmSelect();
    }

    /// <param name="notReceived">The error when no queue received a message.</param>
    public void Wait(TimeSpan timeout, string notReceived)
    {
        _channel.WaitForConfirmsOrDie(timeout);

        if (_refused)
        {
            throw new IOException("The broker refused a message.");
        }

        if (_returned)
        {
            throw new InvalidOperationException(notReceived);
        }
    }
}
