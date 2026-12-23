using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;
using FIAP.AgroSolutions.Alerts.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore;
using FluentAssertions;
using static FIAP.AgroSolutions.Alerts.Tests.Scenarios.AlertScenario;

namespace FIAP.AgroSolutions.Alerts.Tests.Scenarios;

public class AlertLifecycleTests
{
    private const decimal Dry = 20m;

    [Fact]
    public async Task Normal_readings_create_no_alert()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(0.25, 0, 1, rain: 0.1m);

        (await field.AllAlerts()).Should().BeEmpty();
    }

    [Fact]
    public async Task One_reading_of_60_mm_is_heavy_and_extreme_rain()
    {
        await using var field = await CreateAsync();

        await field.Read(0, rain: 60m);

        (await field.Alerts(AlertType.HeavyRain)).Should().ContainSingle();
        (await field.Alerts(AlertType.HeavyRain, AlertSeverity.Critical)).Should().ContainSingle();
    }

    [Fact]
    public async Task Extreme_rain_adds_the_current_reading_to_the_window()
    {
        await using var field = await CreateAsync();

        await field.Read(0, rain: 30m);
        (await field.Alerts(AlertType.HeavyRain, AlertSeverity.Critical)).Should().BeEmpty();

        await field.Read(0.5, rain: 30m);
        (await field.Alerts(AlertType.HeavyRain, AlertSeverity.Critical)).Should().ContainSingle();
    }

    [Fact]
    public async Task Drought_fires_only_after_24_hours()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 23, soil: Dry);
        (await field.AllAlerts()).Should().BeEmpty();

        await field.Read(24, soil: Dry);
        (await field.Alerts(AlertType.Drought)).Should().ContainSingle()
            .Which.TriggeredAtUtc.Should().Be(At(24));
    }

    [Fact]
    public async Task A_hole_in_the_data_does_not_count_as_drought()
    {
        await using var field = await CreateAsync();

        await field.Read(0, soil: Dry);
        await field.Read(240, soil: Dry);

        (await field.AllAlerts()).Should().BeEmpty();
    }

    [Fact]
    public async Task After_a_hole_the_count_starts_again()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 20, soil: Dry);
        await field.ReadEvery(1, 30, 53, soil: Dry);
        (await field.AllAlerts()).Should().BeEmpty();

        await field.Read(54, soil: Dry);
        (await field.Alerts(AlertType.Drought)).Should().ContainSingle();
    }

    [Fact]
    public async Task Drought_closes_when_the_soil_recovers_and_a_new_one_opens_a_new_alert()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 24, soil: Dry);
        await field.Read(25);
        (await field.Alerts(AlertType.Drought)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().Be(At(25));

        await field.ReadEvery(1, 26, 50, soil: Dry);
        var alerts = await field.Alerts(AlertType.Drought);
        alerts.Should().HaveCount(2);
        alerts[1].ResolvedAtUtc.Should().BeNull();
    }

    [Fact]
    public async Task Heavy_rain_stays_open_for_24_hours_after_the_last_heavy_reading()
    {
        await using var field = await CreateAsync();

        await field.Read(0, rain: 25m);
        await field.ReadEvery(1, 1, 4);
        await field.Read(5, rain: 25m);
        await field.ReadEvery(1, 6, 28);
        (await field.Alerts(AlertType.HeavyRain)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().BeNull();

        await field.Read(29);
        (await field.Alerts(AlertType.HeavyRain)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().Be(At(29));
    }

    [Fact]
    public async Task No_rain_needs_7_days_of_data_and_closes_when_it_rains()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(6, 0, 162);
        (await field.Alerts(AlertType.NoRain)).Should().BeEmpty();

        await field.Read(168);
        (await field.Alerts(AlertType.NoRain)).Should().ContainSingle();

        await field.Read(174, rain: 5m);
        (await field.Alerts(AlertType.NoRain)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().Be(At(174));
    }

    [Fact]
    public async Task A_late_reading_changes_neither_the_rule_state_nor_the_alerts()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 20, soil: Dry);
        await field.Read(10.5, rain: 25m);
        await field.ReadEvery(1, 21, 24, soil: Dry);
        (await field.AllAlerts()).Should().ContainSingle()
            .Which.Type.Should().Be(AlertType.Drought);

        await field.Read(23.5);
        (await field.AllAlerts()).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().BeNull();

        await using var ctx = field.Context();
        ctx.FieldStates.Single().LastSoilMoisturePercent.Should().Be(Dry);
    }

    [Fact]
    public async Task A_later_window_includes_a_late_reading()
    {
        await using var field = await CreateAsync();

        await field.Read(1);
        await field.Read(0.75, rain: 30m);
        await field.Read(1.25, rain: 30m);

        (await field.Alerts(AlertType.HeavyRain, AlertSeverity.Critical)).Should().ContainSingle();
    }

    [Fact]
    public async Task After_a_manual_resolve_it_fires_again_only_after_the_interval()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 2, temp: 36m);
        var first = (await field.Alerts(AlertType.HeatStress)).Should().ContainSingle().Subject;
        await field.ResolveByHand(first.Id, 2.5);

        await field.Read(3, temp: 36m);
        (await field.Alerts(AlertType.HeatStress)).Should().ContainSingle();

        await field.Read(4, temp: 36m);
        (await field.Alerts(AlertType.HeatStress)).Should().HaveCount(2);
    }
}

public class FieldResetTests
{
    [Fact]
    public async Task Clearing_a_field_removes_everything_of_that_field_and_can_be_repeated()
    {
        await using var field = await CreateAsync();
        var other = Guid.NewGuid();
        await field.Read(0, rain: 60m);
        await field.Read(0, rain: 60m, fieldId: other);

        for (var i = 0; i < 2; i++)
        {
            await using var ctx = field.Context();
            await new FieldStateRepository(ctx).ClearFieldAsync(field.FieldId, CancellationToken.None);
        }

        await using var after = field.Context();
        after.SensorReadings.Select(x => x.FieldId).Should().Equal(other);
        after.FieldStates.Select(x => x.FieldId).Should().Equal(other);
        after.RuleStates.Select(x => x.FieldId).Distinct().Should().Equal(other);
        after.Alerts.Select(x => x.FieldId).Distinct().Should().Equal(other);
    }

    [Fact]
    public async Task The_database_refuses_a_second_open_alert_of_the_same_rule()
    {
        await using var field = await CreateAsync();
        await field.Read(0, rain: 25m);

        await using var ctx = field.Context();
        var open = ctx.Alerts.Single();
        ctx.Alerts.Add(new Alert { FieldId = open.FieldId, RuleKey = open.RuleKey, Type = open.Type, Message = "Again" });

        await ctx.Invoking(x => x.SaveChangesAsync()).Should().ThrowAsync<DbUpdateException>();
    }

    [Fact]
    public async Task A_rule_enabled_later_starts_on_the_next_reading()
    {
        await using var field = await CreateAsync();
        await using (var ctx = field.Context())
        {
            ctx.AlertRules.Single(x => x.RuleKey == "HeavyRainV1").IsEnabled = false;
            await ctx.SaveChangesAsync();
        }

        await field.Read(0);

        await using (var ctx = field.Context())
        {
            ctx.AlertRules.Single(x => x.RuleKey == "HeavyRainV1").IsEnabled = true;
            await ctx.SaveChangesAsync();
        }

        await field.Read(1, rain: 25m);

        (await field.Alerts(AlertType.HeavyRain)).Should().ContainSingle();
    }
}
