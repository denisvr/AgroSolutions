using FIAP.AgroSolutions.Alerts.Domain.Enums;
using FluentAssertions;
using static FIAP.AgroSolutions.Alerts.Tests.Scenarios.AlertScenario;

namespace FIAP.AgroSolutions.Alerts.Tests.Scenarios;

/// <summary>What rule-engine/state tells about each rule, with the real engine and seeded rules.</summary>
public class RuleStateTests
{
    [Fact]
    public async Task A_duration_rule_resolved_by_hand_waits_for_its_duration()
    {
        await using var field = await CreateAsync();
        await field.ReadEvery(1, 0, 2, temp: 36m);
        (await field.State("HeatStressV1")).CooldownRemainingMinutes.Should().BeNull("the alert is still open");

        await field.ResolveByHand((await field.Alerts(AlertType.HeatStress)).Single().Id, 2.5);
        await field.Read(3, temp: 36m);

        (await field.State("HeatStressV1")).CooldownRemainingMinutes.Should().Be(60);

        await field.Read(4, temp: 36m); // the wait is over and a new alert opens
        (await field.State("HeatStressV1")).CooldownRemainingMinutes.Should().BeNull();
    }

    [Fact]
    public async Task A_cooldown_rule_waits_only_after_its_alert_is_resolved_by_hand()
    {
        await using var field = await CreateAsync();
        await field.Read(0, rain: 25m);
        (await field.State("HeavyRainV1")).CooldownRemainingMinutes.Should().BeNull("the alert is still open");

        await field.ResolveByHand((await field.Alerts(AlertType.HeavyRain)).Single().Id, 0.5);
        await field.Read(1);

        (await field.State("HeavyRainV1")).CooldownRemainingMinutes.Should().Be(23 * 60);
    }

    [Fact]
    public async Task A_rule_whose_condition_ended_has_no_wait()
    {
        await using var field = await CreateAsync();
        await field.ReadEvery(1, 0, 2, temp: 36m);
        await field.ResolveByHand((await field.Alerts(AlertType.HeatStress)).Single().Id, 2.5);

        await field.Read(3, temp: 20m);

        (await field.State("HeatStressV1")).CooldownRemainingMinutes.Should().BeNull();
    }

    [Fact]
    public async Task A_window_without_enough_data_says_so()
    {
        await using var field = await CreateAsync();
        await field.ReadEvery(6, 0, 162);

        (await field.State("NoRain7dV1")).InsufficientData.Should().BeTrue();
        (await field.State("HeatStressV1")).InsufficientData.Should().BeFalse();

        await field.Read(168);
        (await field.State("NoRain7dV1")).InsufficientData.Should().BeFalse();
    }

    [Theory]
    [InlineData("NoRain7dV1", 5)] // it rained: the condition is false, whatever is missing
    [InlineData("HeavyRainCriticalV1", 60)] // above the limit: true, whatever is missing
    public async Task A_total_that_already_decides_needs_no_more_data(string ruleKey, int rain)
    {
        await using var field = await CreateAsync();

        await field.Read(0, rain: rain);

        (await field.State(ruleKey)).InsufficientData.Should().BeFalse();
    }
}
