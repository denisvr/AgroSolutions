using FluentAssertions;
using static FIAP.AgroSolutions.Alerts.Tests.Scenarios.AlertScenario;

namespace FIAP.AgroSolutions.Alerts.Tests.Scenarios;

/// <summary>
/// A clear sent back from the dead-letter queue arrives after newer readings.
/// The scenario receives the reading of hour h one second after it.
/// </summary>
public class LateClearTests
{
    [Theory]
    [InlineData(0.5)]
    [InlineData(1 + 1.0 / 3600)] // received at the very instant of the clear
    public async Task A_clear_older_than_a_received_reading_erases_nothing(double clearedAt)
    {
        await using var field = await CreateAsync();
        await field.Read(0, rain: 30m);
        await field.Read(1, rain: 30m);

        await field.Clear(At(clearedAt));

        await using var ctx = field.Context();
        ctx.SensorReadings.Should().HaveCount(2);
        ctx.FieldStates.Should().ContainSingle();
        ctx.RuleStates.Should().NotBeEmpty();
        ctx.Alerts.Should().NotBeEmpty();
    }

    [Theory]
    [InlineData(1.0)] // after everything received
    [InlineData(null)] // an event published before it carried the time
    public async Task A_clear_after_every_reading_erases_the_field(double? hoursAfterStart)
    {
        await using var field = await CreateAsync();
        await field.Read(0, rain: 60m);

        await field.Clear(hoursAfterStart is { } hours ? At(hours) : null);

        await using var ctx = field.Context();
        ctx.SensorReadings.Should().BeEmpty();
        ctx.FieldStates.Should().BeEmpty();
        ctx.RuleStates.Should().BeEmpty();
        ctx.Alerts.Should().BeEmpty();
    }
}
