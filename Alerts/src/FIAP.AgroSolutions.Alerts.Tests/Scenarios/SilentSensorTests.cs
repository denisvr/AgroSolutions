using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence.Seed;
using FluentAssertions;
using static FIAP.AgroSolutions.Alerts.Tests.Scenarios.AlertScenario;

namespace FIAP.AgroSolutions.Alerts.Tests.Scenarios;

/// <summary>The alert of a sensor that stopped sending, with the server clock given by each check.</summary>
public class SilentSensorTests
{
    private static async Task<AlertScenario> KnownField()
    {
        var field = await CreateAsync();
        await field.Announce();
        return field;
    }

    private static Task<List<Alert>> Stale(AlertScenario field) => field.Alerts(AlertType.SensorStale);

    [Fact]
    public async Task A_day_of_silence_opens_one_alert_however_many_times_it_is_checked()
    {
        await using var field = await KnownField();
        await field.Read(0);

        await field.CheckSilence(24.5);
        await field.CheckSilence(25);
        await field.CheckSilence(80);

        var alert = (await Stale(field)).Should().ContainSingle().Subject;
        alert.TriggeredAtUtc.Should().Be(At(24).AddSeconds(1));
        alert.ResolvedAtUtc.Should().BeNull();
        alert.RuleKey.Should().Be("SensorStaleV1");
        alert.Message.Should().Be("O sensor não envia leituras há 24 h ou mais.");
        alert.Values.Should().Be(new AlertValues(24, 24, null, null, null, null, null));
    }

    [Fact]
    public async Task Nothing_is_raised_before_24_hours()
    {
        await using var field = await KnownField();
        await field.Read(0);

        await field.CheckSilence(23 + 59 / 60.0);

        (await Stale(field)).Should().BeEmpty();
    }

    [Fact]
    public async Task The_alert_closes_when_readings_return()
    {
        await using var field = await KnownField();
        await field.Read(0);
        await field.CheckSilence(25);

        await field.Read(30);
        await field.CheckSilence(30.5);

        (await Stale(field)).Should().ContainSingle().Which.ResolvedAtUtc.Should().Be(At(30).AddSeconds(1));
    }

    [Fact]
    public async Task A_late_reading_proves_that_the_sensor_is_alive()
    {
        await using var field = await KnownField();
        await field.Read(0);
        await field.Read(-5, receivedHour: 20);

        await field.CheckSilence(30);
        (await Stale(field)).Should().BeEmpty();

        await field.CheckSilence(45);
        await field.Read(1, receivedHour: 46);
        await field.CheckSilence(46.5);

        (await Stale(field)).Should().ContainSingle().Which.ResolvedAtUtc.Should().Be(At(46));
    }

    [Fact]
    public async Task An_alert_resolved_by_hand_returns_only_in_the_next_silence()
    {
        await using var field = await KnownField();
        await field.Read(0);
        await field.CheckSilence(25);
        await field.ResolveByHand((await Stale(field)).Single().Id, 26);

        await field.CheckSilence(27);
        await field.CheckSilence(60);
        (await Stale(field)).Should().ContainSingle();

        await field.Read(70);
        await field.CheckSilence(70.5);
        await field.CheckSilence(95);

        var alerts = await Stale(field);
        alerts.Should().HaveCount(2);
        alerts[1].TriggeredAtUtc.Should().Be(At(94).AddSeconds(1));
        alerts[1].ResolvedAtUtc.Should().BeNull();
    }

    [Fact]
    public async Task A_field_that_never_had_a_reading_raises_nothing()
    {
        await using var field = await KnownField();

        await field.CheckSilence(1000);

        (await field.AllAlerts()).Should().BeEmpty();
    }

    [Fact]
    public async Task A_deleted_field_raises_nothing_and_its_open_alert_is_closed()
    {
        await using var field = await KnownField();
        await field.Read(0);
        await field.CheckSilence(25);

        await field.Announce(deleted: true);
        await field.CheckSilence(30);
        await field.CheckSilence(100);

        (await Stale(field)).Should().ContainSingle().Which.ResolvedAtUtc.Should().Be(At(30));
    }

    [Fact]
    public async Task A_field_cleared_by_a_simulation_keeps_no_open_alert()
    {
        await using var field = await KnownField();
        await field.Read(0);
        await field.CheckSilence(25);
        (await Stale(field)).Should().ContainSingle();

        await field.Clear(At(26));
        await field.CheckSilence(60);

        (await field.AllAlerts()).Should().BeEmpty();
    }

    [Fact]
    public async Task A_disabled_rule_does_nothing()
    {
        await using var field = await KnownField();
        await using (var ctx = field.Context())
        {
            ctx.AlertRules.Single(r => r.RuleKey == "SensorStaleV1").IsEnabled = false;
            await ctx.SaveChangesAsync();
        }

        await field.Read(0);
        await field.CheckSilence(100);

        (await field.AllAlerts()).Should().BeEmpty();
    }

    [Fact]
    public async Task The_state_of_the_silence_rule_follows_the_alert()
    {
        await using var field = await KnownField();
        await field.Read(0);
        (await field.State("SensorStaleV1")).AlertActive.Should().BeFalse();

        await field.CheckSilence(25);
        await field.ResolveByHand((await Stale(field)).Single().Id, 26);
        var silent = await field.State("SensorStaleV1");
        silent.AlertActive.Should().BeTrue("the silence goes on");
        silent.MinutesInCondition.Should().BeNull();
        silent.InsufficientData.Should().BeFalse();

        await field.Read(30);
        (await field.State("SensorStaleV1")).AlertActive.Should().BeFalse();
    }

    [Fact]
    public async Task A_reading_keeps_no_engine_state_for_the_silence_rule()
    {
        await using var field = await KnownField();

        await field.Read(0);

        await using var ctx = field.Context();
        ctx.RuleStates.Should().NotBeEmpty().And.NotContain(s => s.RuleKey == "SensorStaleV1");
    }

    [Fact]
    public async Task A_database_seeded_before_the_rule_gets_it_and_keeps_its_changed_limits()
    {
        await using var field = await CreateAsync();
        await using (var old = field.Context())
        {
            old.AlertRules.RemoveRange(old.AlertRules.Where(r => r.RuleKey == "SensorStaleV1"));
            var rain = old.AlertRules.Single(r => r.RuleKey == "HeavyRainV1");
            rain.ThresholdValue = 15m;
            rain.IsEnabled = false;
            await old.SaveChangesAsync();
        }

        await using var ctx = field.Context();
        await RulesSeeder.SeedAsync(ctx);

        ctx.AlertRules.Should().HaveCount(9);
        ctx.AlertRules.Single(r => r.RuleKey == "SensorStaleV1").ThresholdValue.Should().Be(24m);
        var kept = ctx.AlertRules.Single(r => r.RuleKey == "HeavyRainV1");
        (kept.ThresholdValue, kept.IsEnabled).Should().Be((15m, false));
    }
}
