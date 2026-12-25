using FluentAssertions;
using RabbitMQ.Client;
using RabbitMQ.Client.Events;
using System.Reflection;

namespace FIAP.AgroSolutions.Messaging.Tests;

public sealed class PublishConfirmsTests
{
    [Fact]
    public void A_refusal_that_the_client_takes_for_a_confirmation_is_still_a_failure()
    {
        var (confirms, channel) = Create();
        channel.WhileWaiting = () => channel.Nacks?.Invoke(channel, new BasicNackEventArgs());

        confirms.Invoking(c => c.Wait(TimeSpan.FromSeconds(1), "")).Should().Throw<IOException>();
    }

    [Fact]
    public void A_returned_message_is_a_failure()
    {
        var (confirms, channel) = Create();
        channel.WhileWaiting = () => channel.Returns?.Invoke(channel, new BasicReturnEventArgs());

        confirms.Invoking(c => c.Wait(TimeSpan.FromSeconds(1), "nobody")).Should()
            .Throw<InvalidOperationException>().WithMessage("nobody");
    }

    [Fact]
    public void A_confirmation_is_not_a_failure() =>
        Create().Confirms.Invoking(c => c.Wait(TimeSpan.FromSeconds(1), "")).Should().NotThrow();

    private static (PublishConfirms Confirms, FakeChannel Channel) Create()
    {
        var channel = DispatchProxy.Create<IModel, FakeChannel>();
        return (new PublishConfirms(channel), (FakeChannel)(object)channel);
    }

    /// <summary>A channel whose wait never fails, as the client behaves when it misses a refusal.</summary>
    public class FakeChannel : DispatchProxy
    {
        public EventHandler<BasicNackEventArgs>? Nacks;
        public EventHandler<BasicReturnEventArgs>? Returns;
        public Action? WhileWaiting;

        protected override object? Invoke(MethodInfo? method, object?[]? args)
        {
            switch (method!.Name)
            {
                case "add_BasicNacks": Nacks += (EventHandler<BasicNackEventArgs>)args![0]!; break;
                case "add_BasicReturn": Returns += (EventHandler<BasicReturnEventArgs>)args![0]!; break;
                case nameof(IModel.WaitForConfirmsOrDie): WhileWaiting?.Invoke(); break;
                case nameof(IModel.ConfirmSelect): break;
                default: throw new NotSupportedException(method.Name);
            }

            return null;
        }
    }
}
