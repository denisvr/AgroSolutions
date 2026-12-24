using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence.Seed;
using FIAP.AgroSolutions.Testing;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace FIAP.AgroSolutions.Alerts.Tests.Http;

public class AlertsApiTests(ApiFactory<Program, AlertsDbContext> api) : IClassFixture<ApiFactory<Program, AlertsDbContext>>, IAsyncLifetime
{
    private static readonly Guid UserId = Guid.NewGuid();
    private static readonly Guid FieldId = Guid.NewGuid();
    private readonly HttpClient _client = api.CreateClientFor(UserId);

    public Task InitializeAsync() => api.AnnounceFieldAsync(FieldId, UserId);

    public Task DisposeAsync() => Task.CompletedTask;

    [Fact]
    public async Task Business_endpoints_require_sign_in()
    {
        var response = await api.CreateClient().GetAsync($"/api/alerts?fieldId={FieldId}");

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Accepts_the_page_size_used_by_the_dashboard()
    {
        var response = await _client.GetAsync($"/api/readings?fieldId={FieldId}&page=1&pageSize=1500");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Theory]
    [InlineData("page=0", "page")]
    [InlineData("page=2147483647", "page")]
    [InlineData("pageSize=0", "pageSize")]
    [InlineData("pageSize=-1", "pageSize")]
    [InlineData("pageSize=1000000", "pageSize")]
    public async Task Rejects_an_invalid_page_and_names_the_parameter(string query, string parameter)
    {
        await ShouldBeInvalid($"/api/readings?fieldId={FieldId}&{query}", parameter);
        await ShouldBeInvalid($"/api/fields/{FieldId}/sensor/readings?{query}", parameter);
    }

    [Fact]
    public async Task Rejects_an_inverted_period()
    {
        await ShouldBeInvalid($"/api/readings?fieldId={FieldId}&fromUtc=2026-02-01&toUtc=2026-01-01", "toUtc");
    }

    [Theory]
    [InlineData("toUtc=2026-01-02", "fromUtc")]
    [InlineData("fromUtc=2026-01-02", "toUtc")]
    [InlineData("fromUtc=2026-02-01&toUtc=2026-01-01", "toUtc")]
    public async Task Rejects_an_invalid_chart_period_and_names_the_parameter(string query, string parameter)
    {
        await ShouldBeInvalid($"/api/fields/{FieldId}/sensor/series?{query}", $"\"{parameter}\"");
    }

    [Theory]
    [InlineData("/api/alerts")]
    [InlineData("/api/readings")]
    [InlineData("/api/rule-engine/state")]
    public async Task Requires_a_field(string path)
    {
        await ShouldBeInvalid(path, "fieldId");
    }

    [Fact]
    public async Task Field_status_gives_the_drought_limit()
    {
        using (var scope = api.Services.CreateScope())
        {
            await RulesSeeder.SeedAsync(scope.ServiceProvider.GetRequiredService<AlertsDbContext>());
        }

        var status = await _client.GetFromJsonAsync<JsonElement>($"/api/fields/{FieldId}/status");

        status.GetProperty("droughtLimitPercent").GetDecimal().Should().Be(30m);
    }

    [Fact]
    public async Task Field_status_gives_the_last_temperature()
    {
        var fieldId = Guid.NewGuid();
        await api.AnnounceFieldAsync(fieldId, UserId);
        using (var scope = api.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AlertsDbContext>();
            db.FieldStates.Add(new FieldState { FieldId = fieldId, LastTemperatureC = 27.5m });
            await db.SaveChangesAsync();
        }

        var status = await _client.GetFromJsonAsync<JsonElement>($"/api/fields/{fieldId}/status");

        status.GetProperty("lastTemperatureC").GetDecimal().Should().Be(27.5m);
    }

    [Fact]
    public async Task Times_are_written_as_utc()
    {
        var fieldId = Guid.NewGuid();
        await api.AnnounceFieldAsync(fieldId, UserId);
        using (var scope = api.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AlertsDbContext>();
            db.Alerts.Add(new Alert
            {
                FieldId = fieldId,
                Message = "Dry",
                TriggeredAtUtc = new DateTime(2026, 1, 2, 3, 4, 5, DateTimeKind.Utc),
                ResolvedAtUtc = new DateTime(2026, 1, 3, 3, 4, 5, DateTimeKind.Utc)
            });
            await db.SaveChangesAsync();
        }

        var alerts = await _client.GetFromJsonAsync<JsonElement>($"/api/alerts?fieldId={fieldId}");

        alerts[0].GetProperty("triggeredAtUtc").GetString().Should().Be("2026-01-02T03:04:05Z");
        alerts[0].GetProperty("resolvedAtUtc").GetString().Should().Be("2026-01-03T03:04:05Z");
    }

    [Fact]
    public async Task Alerts_give_their_values_on_every_endpoint_and_null_for_older_ones()
    {
        var owner = Guid.NewGuid();
        var fieldId = Guid.NewGuid();
        await api.AnnounceFieldAsync(fieldId, owner);
        using (var scope = api.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AlertsDbContext>();
            db.Alerts.Add(new Alert
            {
                FieldId = fieldId,
                Message = "Dry",
                TriggeredAtUtc = new DateTime(2026, 1, 2, 0, 0, 0, DateTimeKind.Utc),
                Values = new AlertValues(50m, 42.5m, 1440, null, null, null, "Soja")
            });
            db.Alerts.Add(new Alert { FieldId = fieldId, Message = "Old", TriggeredAtUtc = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc) });
            await db.SaveChangesAsync();
        }

        var client = api.CreateClientFor(owner);
        var history = await client.GetFromJsonAsync<JsonElement>($"/api/alerts?fieldId={fieldId}");
        var one = await client.GetFromJsonAsync<JsonElement>($"/api/fields/{fieldId}/status");
        var all = await client.GetFromJsonAsync<JsonElement>("/api/fields/status");

        foreach (var alerts in new[] { history, one.GetProperty("activeAlerts"), all[0].GetProperty("activeAlerts") })
        {
            var values = alerts[0].GetProperty("values");
            values.GetProperty("limit").GetDecimal().Should().Be(50m);
            values.GetProperty("measured").GetDecimal().Should().Be(42.5m);
            values.GetProperty("minutes").GetInt32().Should().Be(1440);
            values.GetProperty("crop").GetString().Should().Be("Soja");
            values.GetProperty("secondary").ValueKind.Should().Be(JsonValueKind.Null);
            alerts[1].GetProperty("values").ValueKind.Should().Be(JsonValueKind.Null);
        }
    }

    [Fact]
    public async Task Rules_say_what_they_watch_and_how_their_alert_closes()
    {
        await SeedRules();

        var rules = await _client.GetFromJsonAsync<JsonElement>("/api/rule-engine/rules");

        var disease = Rule(rules, "DiseaseRiskV1");
        disease.GetProperty("type").GetString().Should().Be("DiseaseRisk");
        disease.GetProperty("severity").GetString().Should().Be("Warning");
        disease.GetProperty("secondaryMetric").GetString().Should().Be("TemperatureC");
        disease.GetProperty("secondaryMinValue").GetDecimal().Should().Be(20m);
        disease.GetProperty("secondaryMaxValue").GetDecimal().Should().Be(32m);
        disease.GetProperty("clearMargin").GetDecimal().Should().Be(5m);

        var extremeRain = Rule(rules, "HeavyRainCriticalV1");
        extremeRain.GetProperty("severity").GetString().Should().Be("Critical");
        foreach (var name in new[] { "secondaryMetric", "secondaryMinValue", "secondaryMaxValue", "clearMargin" })
        {
            extremeRain.GetProperty(name).ValueKind.Should().Be(JsonValueKind.Null, name);
        }

        static JsonElement Rule(JsonElement rules, string key) =>
            rules.EnumerateArray().Single(r => r.GetProperty("ruleKey").GetString() == key);
    }

    [Fact]
    public async Task Crop_limits_list_each_crop_once_and_the_default_limit()
    {
        await SeedRules();

        var limits = await _client.GetFromJsonAsync<JsonElement>("/api/rule-engine/crop-limits");

        limits.GetProperty("defaultLimitPercent").GetDecimal().Should().Be(30m);
        limits.GetProperty("crops").EnumerateArray()
            .Select(c => (c.GetProperty("crop").GetString(), c.GetProperty("limitPercent").GetDecimal()))
            .Should().Equal(
                ("Soja", 50m),
                ("Milho", 45m),
                ("Algodão", 35m),
                ("Café", 60m),
                ("Feijão", 55m),
                ("Cana-de-açúcar", 35m),
                ("Milheto", 45m),
                ("Pastagem", 40m));
    }

    private async Task SeedRules()
    {
        using var scope = api.Services.CreateScope();
        await RulesSeeder.SeedAsync(scope.ServiceProvider.GetRequiredService<AlertsDbContext>());
    }

    private async Task ShouldBeInvalid(string path, string parameter)
    {
        var response = await _client.GetAsync(path);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        (await response.Content.ReadAsStringAsync()).Should().Contain(parameter);
    }
}

/// <summary>Its own database, without the seeded rules.</summary>
public class CropLimitsWithoutRulesTests(ApiFactory<Program, AlertsDbContext> api)
    : IClassFixture<ApiFactory<Program, AlertsDbContext>>
{
    [Fact]
    public async Task There_is_no_default_limit_without_a_drought_rule()
    {
        var limits = await api.CreateClientFor(Guid.NewGuid())
            .GetFromJsonAsync<JsonElement>("/api/rule-engine/crop-limits");

        limits.GetProperty("defaultLimitPercent").ValueKind.Should().Be(JsonValueKind.Null);
        limits.GetProperty("crops").GetArrayLength().Should().Be(8);
    }
}
