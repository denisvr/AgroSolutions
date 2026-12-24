using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.External;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.Testing;
using FluentAssertions;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Http;

public class SensorIngestionApiTests(ApiFactory<Program, IngestionDbContext> api)
    : IClassFixture<ApiFactory<Program, IngestionDbContext>>
{
    private static readonly Guid UserId = Guid.NewGuid();
    private readonly HttpClient _client = api.CreateClientFor(UserId);

    [Fact]
    public async Task Business_endpoints_require_sign_in()
    {
        var response = await api.CreateClient().PostAsJsonAsync("/api/readings", Valid);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Stores_a_valid_reading()
    {
        var reading = Valid;
        await api.AnnounceFieldAsync(reading.FieldId, UserId);

        (await _client.PostAsJsonAsync("/api/readings", reading)).StatusCode.Should().Be(HttpStatusCode.Created);

        var stored = await _client.GetFromJsonAsync<List<ReadingResponse>>($"/api/readings?fieldId={reading.FieldId}");
        stored.Should().ContainSingle().Which.TemperatureC.Should().Be(reading.TemperatureC);
    }

    [Fact]
    public async Task A_resent_reading_is_answered_with_200_and_the_stored_one()
    {
        var reading = Valid;
        await api.AnnounceFieldAsync(reading.FieldId, UserId);
        var first = await _client.PostAsJsonAsync("/api/readings", reading);

        var again = await _client.PostAsJsonAsync("/api/readings", reading);

        first.StatusCode.Should().Be(HttpStatusCode.Created);
        again.StatusCode.Should().Be(HttpStatusCode.OK);
        (await again.Content.ReadFromJsonAsync<ReadingResponse>())!.Id
            .Should().Be((await first.Content.ReadFromJsonAsync<ReadingResponse>())!.Id);
        (await _client.GetFromJsonAsync<List<ReadingResponse>>($"/api/readings?fieldId={reading.FieldId}"))
            .Should().ContainSingle();
    }

    [Fact]
    public async Task Times_are_written_as_utc()
    {
        var reading = Valid with { MeasuredAtUtc = new DateTime(2026, 1, 2, 3, 4, 5, DateTimeKind.Utc) };
        await api.AnnounceFieldAsync(reading.FieldId, UserId);
        (await _client.PostAsJsonAsync("/api/readings", reading)).EnsureSuccessStatusCode();

        var stored = await _client.GetFromJsonAsync<JsonElement>($"/api/readings?fieldId={reading.FieldId}");

        stored[0].GetProperty("measuredAtUtc").GetString().Should().Be("2026-01-02T03:04:05Z");
        stored[0].GetProperty("receivedAtUtc").GetString().Should().EndWith("Z");
    }

    public static TheoryData<CreateReadingRequest, string> ImpossibleReadings => new()
    {
        { Valid with { FieldId = Guid.Empty }, "FieldId" },
        { Valid with { SoilMoisturePercent = 100.4m }, "SoilMoisturePercent" },
        { Valid with { SoilMoisturePercent = -0.1m }, "SoilMoisturePercent" },
        { Valid with { TemperatureC = 900m }, "TemperatureC" },
        { Valid with { TemperatureC = -91m }, "TemperatureC" },
        { Valid with { RainMm = -1m }, "RainMm" },
        { Valid with { RainMm = 2001m }, "RainMm" },
        { Valid with { MeasuredAtUtc = default }, "MeasuredAtUtc" },
        { Valid with { MeasuredAtUtc = new DateTime(2090, 1, 1, 0, 0, 0, DateTimeKind.Utc) }, "MeasuredAtUtc" },
    };

    [Theory]
    [MemberData(nameof(ImpossibleReadings))]
    public async Task Rejects_an_impossible_reading_and_names_the_property(CreateReadingRequest reading, string property)
    {
        await ShouldBeInvalid(await _client.PostAsJsonAsync("/api/readings", reading), property);
    }

    [Fact]
    public async Task Rejects_a_reading_without_a_measurement_instead_of_assuming_zero()
    {
        var json = $$"""{"fieldId":"{{Guid.NewGuid()}}","temperatureC":25,"rainMm":0,"measuredAtUtc":"2026-01-01T00:00:00Z"}""";

        var response = await _client.PostAsync("/api/readings", new StringContent(json, Encoding.UTF8, "application/json"));

        await ShouldBeInvalid(response, "soilMoisturePercent");
    }

    [Theory]
    [InlineData("burst?count=0", "count")]
    [InlineData("burst?count=2001", "count")]
    [InlineData("burst?stepSeconds=-60", "stepSeconds")]
    [InlineData("burst?stepSeconds=2147483647&count=2000", "stepSeconds")]
    [InlineData("weather-history?latitude=90.4&longitude=0", "latitude")]
    [InlineData("weather-history?latitude=0&longitude=-180.4", "longitude")]
    [InlineData("weather-history?latitude=0&longitude=0&days=61", "days")]
    [InlineData("weather-history?latitude=0&longitude=0&stepMinutes=5", "stepMinutes")]
    public async Task Rejects_an_invalid_simulation_and_names_the_parameter(string query, string parameter)
    {
        var response = await _client.PostAsync($"/api/simulate/{query}&fieldId={Guid.NewGuid()}", null);

        await ShouldBeInvalid(response, parameter);
    }

    [Theory]
    [InlineData("GET", "/api/readings")]
    [InlineData("POST", "/api/simulate/burst")]
    [InlineData("POST", "/api/simulate/burst?fieldId=00000000-0000-0000-0000-000000000000")]
    [InlineData("POST", "/api/simulate/weather-history?latitude=0&longitude=0")]
    public async Task Requires_a_field(string method, string path)
    {
        var response = await _client.SendAsync(new HttpRequestMessage(new HttpMethod(method), path));

        await ShouldBeInvalid(response, "fieldId");
    }

    [Theory]
    [InlineData("http error")]
    [InlineData("network")]
    [InlineData("timeout")]
    [InlineData("empty object")]
    [InlineData("empty arrays")]
    [InlineData("mismatched arrays")]
    [InlineData("unparsable time")]
    [InlineData("no usable hour")]
    [InlineData("malformed json")]
    public async Task A_failure_of_the_weather_provider_is_a_503_and_keeps_the_readings(string failure)
    {
        var (response, readings, events) = await SimulateWeather(failure);

        response.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString()
            .Should().Be("O serviço de previsão do tempo não respondeu.");
        readings.Should().ContainSingle();
        events.Should().NotContain("SensorReadingsCleared");
    }

    [Fact]
    public async Task An_hour_without_a_value_is_skipped()
    {
        var (response, readings, _) = await SimulateWeather("null value");

        response.StatusCode.Should().Be(HttpStatusCode.Accepted);
        var reading = readings.Should().ContainSingle().Subject;
        reading.MeasuredAtUtc.Should().Be(DateTime.UtcNow.Date.AddDays(-1).AddHours(2));
        // The rain of the hour without a temperature is not lost: 3 + 4 mm, with up to 0.1 of noise.
        reading.RainMm.Should().BeApproximately(7m, 0.1m);
    }

    [Fact]
    public async Task A_burst_only_if_empty_leaves_a_field_with_readings_alone()
    {
        var reading = Valid;
        await api.AnnounceFieldAsync(reading.FieldId, UserId);
        (await _client.PostAsJsonAsync("/api/readings", reading)).EnsureSuccessStatusCode();

        var response = await _client.PostAsync($"/api/simulate/burst?fieldId={reading.FieldId}&count=2&onlyIfEmpty=true", null);

        response.StatusCode.Should().Be(HttpStatusCode.Conflict);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("detail").GetString()
            .Should().Be("O talhão já tem leituras. Nada foi alterado.");
        (await _client.GetFromJsonAsync<List<ReadingResponse>>($"/api/readings?fieldId={reading.FieldId}"))
            .Should().ContainSingle().Which.TemperatureC.Should().Be(reading.TemperatureC);
        EventsOf(reading.FieldId).Should().NotContain("SensorReadingsCleared");
    }

    [Fact]
    public async Task A_burst_only_if_empty_fills_an_empty_field_without_clearing_it()
    {
        var fieldId = Guid.NewGuid();
        await api.AnnounceFieldAsync(fieldId, UserId);

        var response = await _client.PostAsync($"/api/simulate/burst?fieldId={fieldId}&count=2&onlyIfEmpty=true", null);

        response.StatusCode.Should().Be(HttpStatusCode.Accepted);
        EventsOf(fieldId).Should().Equal("SensorReadingReceived", "SensorReadingReceived");
    }

    private List<string> EventsOf(Guid fieldId)
    {
        using var scope = api.Services.CreateScope();
        return scope.ServiceProvider.GetRequiredService<IngestionDbContext>().OutboxMessages
            .Where(m => m.Payload.Contains(fieldId.ToString()))
            .Select(m => m.Type)
            .ToList();
    }

    /// <summary>Stores one reading and asks for the weather history of a provider that answers badly.</summary>
    private async Task<(HttpResponseMessage, List<ReadingResponse>, List<string>)> SimulateWeather(string failure)
    {
        using var app = api.WithWebHostBuilder(b => b.ConfigureTestServices(s => s
            .AddHttpClient<IWeatherHistoryClient, OpenMeteoWeatherHistoryClient>()
            .ConfigurePrimaryHttpMessageHandler(() => new FailingProvider(failure))));
        var client = app.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.UserHeader, UserId.ToString());
        var reading = Valid;
        await api.AnnounceFieldAsync(reading.FieldId, UserId);
        (await client.PostAsJsonAsync("/api/readings", reading)).EnsureSuccessStatusCode();

        var response = await client.PostAsync(
            $"/api/simulate/weather-history?fieldId={reading.FieldId}&latitude=0&longitude=0", null);

        var readings = await client.GetFromJsonAsync<List<ReadingResponse>>($"/api/readings?fieldId={reading.FieldId}");
        using var scope = app.Services.CreateScope();
        var events = scope.ServiceProvider.GetRequiredService<IngestionDbContext>().OutboxMessages
            .Where(m => m.Payload.Contains(reading.FieldId.ToString()))
            .Select(m => m.Type)
            .ToList();
        return (response, readings!, events);
    }

    private sealed class FailingProvider(string failure) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            failure switch
            {
                "http error" => Task.FromResult(new HttpResponseMessage(HttpStatusCode.BadGateway)),
                "network" => throw new HttpRequestException("unreachable"),
                // What HttpClient throws when its own timeout expires.
                "timeout" => throw new TaskCanceledException("timeout", new TimeoutException()),
                _ => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(Body(failure), Encoding.UTF8, "application/json")
                })
            };

        private static string Body(string failure)
        {
            var hour = $"\"{DateTime.UtcNow.Date.AddDays(-1):yyyy-MM-dd}T00:00\"";
            static string Hourly(string time, string temperature, string rain) =>
                $$$"""{"hourly":{"time":[{{{time}}}],"temperature_2m":[{{{temperature}}}],"precipitation":[{{{rain}}}]}}""";

            return failure switch
            {
                "empty object" => "{}",
                "empty arrays" => Hourly("", "", ""),
                "mismatched arrays" => Hourly($"{hour},{hour}", "20", "0,0"),
                "unparsable time" => Hourly($"{hour},\"yesterday\"", "20,20", "0,0"),
                "no usable hour" => Hourly("\"2999-01-01T00:00\"", "20", "0"),
                "malformed json" => "{\"hourly\":",
                "null value" => Hourly($"{hour},{hour.Replace("T00", "T01")},{hour.Replace("T00", "T02")}", "20,null,20", "null,3,4"),
                _ => throw new ArgumentOutOfRangeException(nameof(failure), failure, null)
            };
        }
    }

    private static CreateReadingRequest Valid => new(Guid.NewGuid(), 55m, 26.5m, 1.2m, DateTime.UtcNow);

    private static async Task ShouldBeInvalid(HttpResponseMessage response, string property)
    {
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        (await response.Content.ReadAsStringAsync()).Should().Contain(property);
    }
}
