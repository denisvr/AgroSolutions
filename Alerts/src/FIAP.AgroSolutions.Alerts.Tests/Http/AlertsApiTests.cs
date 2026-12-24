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

    private async Task ShouldBeInvalid(string path, string parameter)
    {
        var response = await _client.GetAsync(path);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        (await response.Content.ReadAsStringAsync()).Should().Contain(parameter);
    }
}
