using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Alerts.Infrastructure.Monitoring;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace FIAP.AgroSolutions.Alerts.Tests.Unit.Infrastructure;

public class SilentSensorMonitorTests
{
    [Fact]
    public async Task Waits_a_period_before_the_first_check_and_goes_on_after_a_failure()
    {
        var checks = 0;
        var twice = new TaskCompletionSource();
        await using var services = new ServiceCollection()
            .AddScoped<SilentSensorService>(_ =>
            {
                if (++checks == 2)
                {
                    twice.TrySetResult();
                }

                throw new InvalidOperationException("The database is down.");
            })
            .BuildServiceProvider();
        var clock = new FastClock();
        using var monitor = new SilentSensorMonitor(services.GetRequiredService<IServiceScopeFactory>(), clock,
            NullLogger<SilentSensorMonitor>.Instance);

        await monitor.StartAsync(default);
        await twice.Task.WaitAsync(TimeSpan.FromSeconds(5));
        await monitor.StopAsync(default);

        clock.FirstTick.Should().Be(TimeSpan.FromMinutes(1));
    }

    /// <summary>Keeps what was asked and ticks every few milliseconds.</summary>
    private sealed class FastClock : TimeProvider
    {
        public TimeSpan? FirstTick { get; private set; }

        public override ITimer CreateTimer(TimerCallback callback, object? state, TimeSpan dueTime, TimeSpan period)
        {
            FirstTick = dueTime;
            return System.CreateTimer(callback, state, TimeSpan.FromMilliseconds(10), TimeSpan.FromMilliseconds(10));
        }
    }
}
