using FIAP.AgroSolutions.ServiceDefaults;
using FluentAssertions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using System.Net;
using System.Security.Claims;
using System.Text.Json.Nodes;

namespace FIAP.AgroSolutions.Farm.Tests.Http;

// Usa uma aplicação mínima porque a ApiFactory troca a autenticação.
public class DevelopmentSignInTests
{
    private const string UserId = "11111111-1111-4111-8111-111111111111";

    [Fact]
    public async Task Setting_in_production_stops_the_startup()
    {
        var start = () => StartAsync(Environments.Production, enabled: true);

        await start.Should().ThrowAsync<InvalidOperationException>().WithMessage("DevelopmentSignIn*");
    }

    [Fact]
    public async Task Without_the_setting_the_header_is_ignored()
    {
        await using var app = await StartAsync(Environments.Development, enabled: false);

        var response = await GetAsync(app, $"Development {UserId}");

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

#if DEBUG
    [Fact]
    public async Task With_the_setting_the_header_signs_the_user_in()
    {
        await using var app = await StartAsync(Environments.Development, enabled: true);

        var response = await GetAsync(app, $"Development {UserId}");

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        (await response.Content.ReadAsStringAsync()).Should().Contain(UserId);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Swagger_offers_the_header_only_when_the_setting_is_on(bool enabled)
    {
        await using var app = await StartAsync(Environments.Development, enabled);

        var document = JsonNode.Parse(await app.GetTestClient().GetStringAsync("/swagger/v1/swagger.json"))!;

        var scheme = document["components"]!["securitySchemes"]!["Development"];
        if (!enabled)
        {
            scheme.Should().BeNull();
            return;
        }

        scheme!["type"]!.GetValue<string>().Should().Be("apiKey");
        scheme["in"]!.GetValue<string>().Should().Be("header");
        scheme["name"]!.GetValue<string>().Should().Be("Authorization");
        document["security"]!.AsArray().Should().Contain(r => r!.AsObject().ContainsKey("Development"));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("Development")]
    [InlineData("Development not-a-guid")]
    [InlineData($"Bearer {UserId}")]
    public async Task With_the_setting_a_missing_or_invalid_header_gets_401(string? authorization)
    {
        await using var app = await StartAsync(Environments.Development, enabled: true);

        var response = await GetAsync(app, authorization);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }
#else
    [Fact]
    public async Task In_a_release_build_the_setting_stops_the_startup_even_in_development()
    {
        var start = () => StartAsync(Environments.Development, enabled: true);

        await start.Should().ThrowAsync<InvalidOperationException>().WithMessage("DevelopmentSignIn*");
    }
#endif

    private static async Task<WebApplication> StartAsync(string environment, bool enabled)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions { EnvironmentName = environment });
        builder.WebHost.UseTestServer();
        builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["DevelopmentSignIn"] = enabled ? "true" : null,
            ["AzureAd:Instance"] = "https://login.microsoftonline.com/",
            ["AzureAd:TenantId"] = "00000000-0000-0000-0000-000000000001",
            ["AzureAd:ClientId"] = "00000000-0000-0000-0000-000000000002",
            ["SwaggerOAuth:ApiAudience"] = "api://test",
            ["ConnectionStrings:TestDb"] = "Server=unused"
        });
        builder.AddServiceDefaults("Test API", "agro-test", "TestDb");

        var app = builder.Build();
        app.UseServiceDefaults();
        app.MapGet("/me", (ClaimsPrincipal user) => user.GetUserId()).RequireAuthorization();
        await app.StartAsync();

        return app;
    }

    private static Task<HttpResponseMessage> GetAsync(WebApplication app, string? authorization)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, "/me");
        if (authorization is not null)
        {
            request.Headers.TryAddWithoutValidation("Authorization", authorization);
        }

        return app.GetTestClient().SendAsync(request);
    }
}
