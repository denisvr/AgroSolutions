using FIAP.AgroSolutions.Farm.Api.Controllers;
using FIAP.AgroSolutions.Farm.Application.Abstractions;
using FIAP.AgroSolutions.Farm.Application.DTOs;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using FIAP.AgroSolutions.Farm.Tests.TestCommon.Http;
using FIAP.AgroSolutions.Testing;
using FluentAssertions;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;

namespace FIAP.AgroSolutions.Farm.Tests.Http;

public class WeatherApiTests(ApiFactory<Program, FarmDbContext> api) : IClassFixture<ApiFactory<Program, FarmDbContext>>
{
    private const string Forecast = """
        {"latitude":-9.39,"longitude":-40.5,
         "current":{"time":"2026-02-23T00:00:00Z","temperature_2m":25.5,"precipitation":0,"weather_code":3,"wind_speed_10m":10},
         "daily":{"time":["2026-02-23"],"temperature_2m_max":[30],"temperature_2m_min":[20],"precipitation_sum":[5],"weather_code":[3]}}
        """;

    private readonly Guid _userId = Guid.NewGuid();

    private const string Current = """
        "current":{"time":"2026-02-23T00:00:00Z","temperature_2m":25.5,"precipitation":0,"weather_code":3,"wind_speed_10m":10}
        """;

    public static TheoryData<string> Failures => new()
    {
        "http error", "network", "timeout",
        "{}", "null", "{\"current\":",
        // A daily array shorter than the days, and only one of them there.
        "{" + Current + ",\"daily\":{\"time\":[\"2026-02-23\",\"2026-02-24\"],\"temperature_2m_max\":[30],"
            + "\"temperature_2m_min\":[20,20],\"precipitation_sum\":[5,5],\"weather_code\":[3,3]}}",
        "{" + Current + ",\"daily\":{\"time\":[\"2026-02-23\"]}}"
    };

    [Theory]
    [MemberData(nameof(Failures))]
    public async Task A_failure_of_the_weather_provider_is_a_503_that_is_not_cached(string failure)
    {
        var failing = true;
        var provider = new StubHttpMessageHandler(_ => !failing
            ? StubHttpMessageHandler.Json(Forecast)
            : failure switch
            {
                "http error" => StubHttpMessageHandler.Json("{}", HttpStatusCode.InternalServerError),
                "network" => throw new HttpRequestException("unreachable"),
                // What HttpClient throws when its own timeout expires.
                "timeout" => throw new TaskCanceledException("timeout", new TimeoutException()),
                _ => StubHttpMessageHandler.Json(failure)
            });
        using var app = api.WithWebHostBuilder(b => b.ConfigureTestServices(s =>
            s.AddHttpClient("openmeteo").ConfigurePrimaryHttpMessageHandler(() => provider)));
        var client = app.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.UserHeader, _userId.ToString());
        var url = $"/api/weather/field/{await CreateField(client, -9.39m)}";

        var response = await client.GetAsync(url);

        response.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString()
            .Should().Be("O serviço de previsão do tempo não respondeu.");

        failing = false;
        (await client.GetAsync(url)).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task A_field_without_a_position_gets_a_problem_response()
    {
        var client = api.CreateClientFor(_userId);
        var fieldId = await CreateField(client, latitude: null);

        var response = await client.GetAsync($"/api/weather/field/{fieldId}");

        response.StatusCode.Should().Be(HttpStatusCode.NotFound);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
    }

    [Fact]
    public async Task A_request_cancelled_by_the_caller_is_not_reported_as_a_provider_failure()
    {
        var service = new Mock<IWeatherQueryService>();
        service.Setup(s => s.GetForecastByFieldAsync(It.IsAny<Guid>(), It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new TaskCanceledException());
        var controller = new WeatherController(service.Object, NullLogger<WeatherController>.Instance)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity([new Claim("oid", _userId.ToString())], "Test"))
                }
            }
        };

        var call = () => controller.GetByField(Guid.NewGuid(), new CancellationToken(canceled: true));

        await call.Should().ThrowAsync<TaskCanceledException>();
    }

    private static async Task<Guid> CreateField(HttpClient client, decimal? latitude)
    {
        var farm = await (await client.PostAsJsonAsync("/api/farms", new CreateFarmRequest("Farm", null, latitude, -40.5m)))
            .Content.ReadFromJsonAsync<FarmResponse>();
        var response = await client.PostAsJsonAsync($"/api/farms/{farm!.Id}/fields",
            new CreateFieldRequest("Field", "Soy", null, null, null));
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await response.Content.ReadFromJsonAsync<FieldResponse>())!.Id;
    }
}
