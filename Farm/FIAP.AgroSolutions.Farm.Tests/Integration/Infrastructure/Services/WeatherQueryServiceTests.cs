using FIAP.AgroSolutions.Farm.Domain.Entities;
using FIAP.AgroSolutions.Farm.Infrastructure.Services;
using FIAP.AgroSolutions.Farm.Tests.TestCommon.Db;
using FIAP.AgroSolutions.Farm.Tests.TestCommon.Http;
using FluentAssertions;
using Microsoft.Extensions.Caching.Memory;

namespace FIAP.AgroSolutions.Farm.Tests.Integration.Infrastructure.Services;

public class WeatherQueryServiceTests
{
    private static string OkForecastJson(double lat, double lon) =>
        $$"""
        {
          "latitude": {{lat}},
          "longitude": {{lon}},
          "current": {
            "time": "2026-02-23T00:00:00Z",
            "temperature_2m": 25.5,
            "precipitation": 1.2,
            "weather_code": 3,
            "wind_speed_10m": 10.0
          },
          "daily": {
            "time": ["2026-02-23"],
            "temperature_2m_max": [30.0],
            "temperature_2m_min": [20.0],
            "precipitation_sum": [5.0],
            "weather_code": [3]
          }
        }
        """;

    [Fact]
    public async Task GetForecastByFieldAsync_ShouldFallbackToFarmLatLon_AndReturnLocationLabel()
    {
        await using var db = new SqliteInMemoryDb();
        using var ctx = FarmDbContextFactory.Create(db.Connection);

        var owner = Guid.NewGuid();
        var farm = new Domain.Entities.Farm
        {
            OwnerUserId = owner,
            Name = "Fazenda Santa Clara",
            Latitude = -12.542m,
            Longitude = -55.721m
        };

        var field = new Field
        {
            OwnerUserId = owner,
            FarmId = farm.Id,
            Name = "Talhão 01",
            Crop = "Soja",
            Latitude = null,
            Longitude = null
        };

        ctx.Farms.Add(farm);
        ctx.Fields.Add(field);
        await ctx.SaveChangesAsync();

        var handler = new StubHttpMessageHandler(req =>
        {
            req.RequestUri!.ToString().Should().Contain("latitude=-12.542");
            req.RequestUri!.ToString().Should().Contain("longitude=-55.721");
            return StubHttpMessageHandler.Json(OkForecastJson(-12.542, -55.721));
        });

        var client = new HttpClient(handler) { BaseAddress = new Uri("https://api.open-meteo.com/") };
        var httpFactory = new StubHttpClientFactory(client);

        var cache = new MemoryCache(new MemoryCacheOptions());

        var sut = new WeatherQueryService(ctx, httpFactory, cache);

        var res = await sut.GetForecastByFieldAsync(owner, field.Id, CancellationToken.None);

        res.Should().NotBeNull();
        res!.Location.Should().Be("Fazenda Santa Clara • Talhão 01");
        res.Current.TemperatureC.Should().Be(25.5);
        res.Daily.Should().ContainSingle().Which.DateUtc.Should().Be(new DateOnly(2026, 2, 23));
        handler.CallCount.Should().Be(1);

        // cache: segunda chamada não chama http de novo
        var res2 = await sut.GetForecastByFieldAsync(owner, field.Id, CancellationToken.None);
        res2.Should().NotBeNull();
        handler.CallCount.Should().Be(1);
    }

    [Theory]
    [InlineData(-55.721, "latitude=-12.542&longitude=-55.721")]
    [InlineData(null, null)]
    public async Task A_field_with_half_a_position_never_mixes_it_with_the_farm(double? farmLongitude, string? expected)
    {
        await using var db = new SqliteInMemoryDb();
        using var ctx = FarmDbContextFactory.Create(db.Connection);
        var owner = Guid.NewGuid();
        var farm = new Domain.Entities.Farm
        {
            OwnerUserId = owner,
            Name = "Fazenda",
            Latitude = -12.542m,
            Longitude = (decimal?)farmLongitude
        };
        var field = new Field { OwnerUserId = owner, FarmId = farm.Id, Name = "Talhão", Crop = "Soja", Latitude = -1m };
        ctx.Farms.Add(farm);
        ctx.Fields.Add(field);
        await ctx.SaveChangesAsync();

        string? asked = null;
        var handler = new StubHttpMessageHandler(req =>
        {
            asked = req.RequestUri!.Query;
            return StubHttpMessageHandler.Json(OkForecastJson(-12.542, -55.721));
        });
        var client = new HttpClient(handler) { BaseAddress = new Uri("https://api.open-meteo.com/") };
        var sut = new WeatherQueryService(ctx, new StubHttpClientFactory(client), new MemoryCache(new MemoryCacheOptions()));

        var result = await sut.GetForecastByFieldAsync(owner, field.Id, CancellationToken.None);

        if (expected is null)
        {
            result.Should().BeNull();
            handler.CallCount.Should().Be(0);
        }
        else
        {
            asked.Should().Contain(expected);
        }
    }
}
