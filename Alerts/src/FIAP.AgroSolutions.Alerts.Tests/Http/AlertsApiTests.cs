using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence;
using FIAP.AgroSolutions.Testing;
using FluentAssertions;
using System.Net;

namespace FIAP.AgroSolutions.Alerts.Tests.Http;

public class AlertsApiTests(ApiFactory<Program, AlertsDbContext> api) : IClassFixture<ApiFactory<Program, AlertsDbContext>>
{
    private static readonly Guid FieldId = Guid.NewGuid();
    private readonly HttpClient _client = api.CreateClientFor(Guid.NewGuid());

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
    public async Task Requires_a_field(string path)
    {
        await ShouldBeInvalid(path, "fieldId");
    }

    private async Task ShouldBeInvalid(string path, string parameter)
    {
        var response = await _client.GetAsync(path);

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        (await response.Content.ReadAsStringAsync()).Should().Contain(parameter);
    }
}
