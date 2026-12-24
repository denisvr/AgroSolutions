using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence.Seed;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;
using FIAP.AgroSolutions.Alerts.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore;
using FluentAssertions;
using System.Diagnostics;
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
    public async Task The_trace_records_the_alert_opened_and_closed()
    {
        await using var field = await CreateAsync();
        using var processing = new Activity("process").Start();

        await field.Read(0, rain: 30m);
        await field.Read(48);

        var events = processing.Events
            .Select(e => (e.Name, Rule: e.Tags.Single(t => t.Key == "alert.rule_key").Value,
                Field: e.Tags.Single(t => t.Key == "field.id").Value))
            .ToList();
        var rule = (await field.AllAlerts()).Should().ContainSingle().Subject.RuleKey;
        events.Should().Equal(
            ("alert opened", rule, field.FieldId.ToString()),
            ("alert closed", rule, field.FieldId.ToString()));
    }

    [Fact]
    public async Task The_trace_records_an_alert_only_once_it_is_saved()
    {
        await using var field = await CreateAsync();
        using var processing = new Activity("process").Start();

        var failed = () => field.Read(0, rain: 30m, saveFails: true);
        await failed.Should().ThrowAsync<InvalidOperationException>();
        processing.Events.Should().BeEmpty();

        await field.Read(0, rain: 30m); // The next attempt.
        processing.Events.Should().ContainSingle().Which.Name.Should().Be("alert opened");
    }

    [Fact]
    public async Task Drought_keeps_the_values_with_the_general_limit()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 24, soil: Dry);

        (await field.Alerts(AlertType.Drought)).Should().ContainSingle()
            .Which.Values.Should().Be(new AlertValues(30m, Dry, 1440, null, null, null, null));
    }

    [Fact]
    public async Task Drought_keeps_the_crop_whose_limit_was_applied()
    {
        await using var field = await CreateAsync();
        await field.SetCrop(" Soja ");

        await field.ReadEvery(1, 0, 24, soil: 42.5m);

        (await field.Alerts(AlertType.Drought)).Should().ContainSingle()
            .Which.Values.Should().Be(new AlertValues(50m, 42.5m, 1440, null, null, null, "Soja"));
    }

    [Fact]
    public async Task A_crop_is_only_kept_by_the_drought_rule()
    {
        await using var field = await CreateAsync();
        await field.SetCrop("Soja");

        await field.ReadEvery(1, 0, 2, temp: 36m);

        (await field.Alerts(AlertType.HeatStress)).Should().ContainSingle()
            .Which.Values.Should().Be(new AlertValues(35m, 36m, 120, null, null, null, null));
    }

    [Fact]
    public async Task Disease_risk_keeps_the_second_metric_and_its_range()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 12, soil: 75m, temp: 25m);

        (await field.Alerts(AlertType.DiseaseRisk)).Should().ContainSingle()
            .Which.Values.Should().Be(new AlertValues(70m, 75m, 720, 25m, 20m, 32m, null));
    }

    [Fact]
    public async Task Rain_keeps_the_reading_or_the_total_of_the_window()
    {
        await using var field = await CreateAsync();

        await field.Read(0, rain: 30m);
        await field.Read(0.5, rain: 30.5m);

        (await field.Alerts(AlertType.HeavyRain)).Should().ContainSingle()
            .Which.Values.Should().Be(new AlertValues(20m, 30m, null, null, null, null, null));
        (await field.Alerts(AlertType.HeavyRain, AlertSeverity.Critical)).Should().ContainSingle()
            .Which.Values.Should().Be(new AlertValues(50m, 60.5m, 60, null, null, null, null));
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

    [Fact]
    public async Task Readings_oscillating_around_the_limit_keep_one_open_alert()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 24, soil: Dry);
        for (var hour = 25; hour <= 80; hour += 2)
        {
            await field.Read(hour, soil: 31m);
            await field.Read(hour + 1, soil: 29m);
        }

        await field.Read(83, soil: 34.9m);
        (await field.Alerts(AlertType.Drought)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().BeNull();

        await field.Read(84, soil: 35m);
        (await field.Alerts(AlertType.Drought)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().Be(At(84));
    }

    [Fact]
    public async Task The_margin_neither_delays_nor_anticipates_the_alert()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 30, soil: 31m);
        (await field.AllAlerts()).Should().BeEmpty();

        await field.ReadEvery(1, 31, 55, soil: 29.9m);
        (await field.Alerts(AlertType.Drought)).Should().ContainSingle()
            .Which.TriggeredAtUtc.Should().Be(At(55));
    }

    [Fact]
    public async Task Before_the_alert_a_reading_inside_the_margin_restarts_the_count()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 23, soil: 29m);
        await field.Read(24, soil: 31m);
        await field.ReadEvery(1, 25, 48, soil: 29m);
        (await field.AllAlerts()).Should().BeEmpty();

        await field.Read(49, soil: 29m);
        (await field.Alerts(AlertType.Drought)).Should().ContainSingle();
    }

    [Fact]
    public async Task Heat_closes_only_below_the_margin()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 2, temp: 36m);
        await field.Read(3, temp: 34m);
        (await field.Alerts(AlertType.HeatStress)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().BeNull();

        await field.Read(4, temp: 33.9m);
        (await field.Alerts(AlertType.HeatStress)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().Be(At(4));
    }

    [Fact]
    public async Task Disease_risk_closes_when_the_temperature_leaves_the_range()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 12, soil: 75m);
        await field.Read(13, soil: 68m);
        (await field.Alerts(AlertType.DiseaseRisk)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().BeNull();

        await field.Read(14, soil: 68m, temp: 33m);
        (await field.Alerts(AlertType.DiseaseRisk)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().Be(At(14));
    }

    [Fact]
    public async Task After_a_manual_resolve_a_reading_inside_the_margin_does_not_fire()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 2, temp: 36m);
        var first = (await field.Alerts(AlertType.HeatStress)).Single();
        await field.ResolveByHand(first.Id, 2.5);

        await field.ReadEvery(1, 3, 8, temp: 34.5m);

        (await field.Alerts(AlertType.HeatStress)).Should().ContainSingle();
    }

    [Fact]
    public async Task Messages_give_the_value_that_opened_the_alert_and_the_limit()
    {
        await using var field = await CreateAsync();

        await field.ReadEvery(1, 0, 24, soil: 28m);
        await field.ReadEvery(1, 25, 27, temp: 36.5m);

        (await field.Alerts(AlertType.Drought)).Single().Message
            .Should().Be("Umidade do solo abaixo de 30% por 24 h. Medição que abriu o alerta: 28%. Limite geral.");
        (await field.Alerts(AlertType.HeatStress)).Single().Message
            .Should().Be("Temperatura de 35 °C ou mais por 2 h, com risco de estresse por calor. Medição que abriu o alerta: 36,5 °C.");
    }

    [Fact]
    public async Task A_database_that_already_has_rules_gets_the_new_messages_and_keeps_its_limits()
    {
        await using var field = await CreateAsync();
        await using (var old = field.Context())
        {
            var rule = old.AlertRules.Single(r => r.RuleKey == "HeavyRainV1");
            rule.MessageTemplate = "old text";
            rule.ThresholdValue = 15m;
            await old.SaveChangesAsync();
        }

        await using var ctx = field.Context();
        await RulesSeeder.SeedAsync(ctx);

        ctx.AlertRules.Count().Should().Be(8);
        var updated = ctx.AlertRules.Single(r => r.RuleKey == "HeavyRainV1");
        updated.MessageTemplate.Should().StartWith("Choveu");
        updated.ThresholdValue.Should().Be(15m);
    }

    [Fact]
    public async Task Rain_messages_are_plain_sentences()
    {
        await using var field = await CreateAsync();

        await field.Read(0, rain: 56.89m);

        (await field.AllAlerts()).Select(a => a.Message).Should().BeEquivalentTo(
            "Choveu 56,89 mm em 60 minutos. O limite é 50 mm.",
            "Choveu 56,89 mm em uma única leitura. O limite é 20 mm.");
    }

    [Theory]
    [InlineData("Soja", 1)]
    [InlineData("Algodão", 0)]
    [InlineData("Trigo", 0)] // not in the table: the general limit of 30%
    public async Task The_drought_limit_depends_on_the_crop(string crop, int alerts)
    {
        await using var field = await CreateAsync();
        await field.SetCrop(crop);

        await field.ReadEvery(1, 0, 24, soil: 45m);

        (await field.Alerts(AlertType.Drought)).Should().HaveCount(alerts);
    }

    [Fact]
    public async Task A_new_crop_is_used_on_the_next_reading()
    {
        await using var field = await CreateAsync();
        await field.SetCrop("Algodão");
        await field.ReadEvery(1, 0, 30, soil: 45m);

        await field.SetCrop("Café");
        await field.ReadEvery(1, 31, 54, soil: 45m);
        (await field.AllAlerts()).Should().BeEmpty();

        await field.Read(55, soil: 45m);
        (await field.Alerts(AlertType.Drought)).Should().ContainSingle()
            .Which.Message.Should().Be("Umidade do solo abaixo de 60% por 24 h. Medição que abriu o alerta: 45%. Limite para Café.");
    }

    [Fact]
    public async Task The_margin_applies_to_the_limit_of_the_crop()
    {
        await using var field = await CreateAsync();
        await field.SetCrop("Soja");
        await field.ReadEvery(1, 0, 24, soil: 28m);

        await field.Read(25, soil: 54.9m);
        (await field.Alerts(AlertType.Drought)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().BeNull();

        await field.Read(26, soil: 55m);
        (await field.Alerts(AlertType.Drought)).Should().ContainSingle()
            .Which.ResolvedAtUtc.Should().Be(At(26));
    }
}

public class CropDroughtLimitsTests
{
    [Theory]
    [InlineData("Soja", 50)]
    [InlineData("Milho", 45)]
    [InlineData("Algodão", 35)]
    [InlineData("Café", 60)]
    [InlineData("Feijão", 55)]
    [InlineData("Cana-de-açúcar", 35)]
    [InlineData("Milheto", 45)]
    [InlineData("Pastagem", 40)]
    [InlineData("  SOJA ", 50)]
    [InlineData("algodao", 35)]
    [InlineData("CAFÉ", 60)]
    [InlineData("Cafe\u0301", 60)] // accent typed as a separate character
    [InlineData("FEIJÃO", 55)]
    [InlineData("cana", 35)]
    [InlineData("Pasto", 40)]
    public void Matches_the_text_typed_by_the_user(string crop, int limit) =>
        CropDroughtLimits.For(crop).Should().Be(limit);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("Trigo")]
    [InlineData("Soja e milho")]
    public void Has_no_limit_for_other_crops(string? crop) => CropDroughtLimits.For(crop).Should().BeNull();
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
            await new FieldStateRepository(ctx).ClearFieldAsync(field.FieldId, null, CancellationToken.None);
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
