using FIAP.AgroSolutions.Farm.Application.Abstractions;
using FIAP.AgroSolutions.Farm.Application.DTOs;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using System.Globalization;
using System.Net.Http.Json;

namespace FIAP.AgroSolutions.Farm.Infrastructure.Services;

public sealed class WeatherQueryService : IWeatherQueryService
{
    private readonly FarmDbContext _db;
    private readonly IHttpClientFactory _http;
    private readonly IMemoryCache _cache;

    private static readonly TimeSpan CacheTtl = TimeSpan.FromMinutes(10);

    public WeatherQueryService(FarmDbContext db, IHttpClientFactory http, IMemoryCache cache)
    {
        _db = db;
        _http = http;
        _cache = cache;
    }

    public async Task<WeatherForecastResponse?> GetForecastByFieldAsync(Guid ownerUserId, Guid fieldId, CancellationToken ct)
    {
        // pega Field + Farm (pra fallback e label)
        var field = await _db.Fields
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == fieldId && x.OwnerUserId == ownerUserId, ct);

        if (field is null)
        {
            return null;
        }

        var farm = await _db.Farms
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.Id == field.FarmId && x.OwnerUserId == ownerUserId, ct);

        if (farm is null)
        {
            return null;
        }

        // resolve lat/lon: Field override -> Farm
        var lat = field.Latitude ?? farm.Latitude;
        var lon = field.Longitude ?? farm.Longitude;
        if (lat is null || lon is null)
        {
            return null;
        }

        var latD = (double)lat.Value;
        var lonD = (double)lon.Value;

        // cache estável por coordenadas
        var latR = Math.Round(latD, 4);
        var lonR = Math.Round(lonD, 4);

        var cacheKey = $"weather:v2:field={fieldId}:lat={latR.ToString(CultureInfo.InvariantCulture)}:lon={lonR.ToString(CultureInfo.InvariantCulture)}";
        if (_cache.TryGetValue(cacheKey, out WeatherForecastResponse cached))
        {
            return cached;
        }

        var label = $"{farm.Name} • {field.Name}";
        var forecast = await ForecastAsync(label, latD, lonD, ct);
        if (forecast is null)
        {
            return null;
        }

        _cache.Set(cacheKey, forecast, CacheTtl);
        return forecast;
    }

    private async Task<WeatherForecastResponse?> ForecastAsync(string location, double lat, double lon, CancellationToken ct)
    {
        var client = _http.CreateClient("openmeteo");

        var url =
            "v1/forecast" +
            $"?latitude={lat.ToString(CultureInfo.InvariantCulture)}" +
            $"&longitude={lon.ToString(CultureInfo.InvariantCulture)}" +
            "&current=temperature_2m,precipitation,weather_code,wind_speed_10m" +
            "&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code" +
            "&timezone=UTC";

        using var resp = await client.GetAsync(url, ct);
        resp.EnsureSuccessStatusCode();

        var res = await resp.Content.ReadFromJsonAsync<ForecastResponse>(cancellationToken: ct);
        if (res?.current is null || res.daily is null)
        {
            return null;
        }

        var current = new WeatherCurrent(
            TimeUtc: DateTime.SpecifyKind(res.current.time, DateTimeKind.Utc),
            TemperatureC: res.current.temperature_2m,
            WindSpeedKmh: res.current.wind_speed_10m,
            PrecipitationMm: res.current.precipitation,
            WeatherCode: res.current.weather_code
        );

        var daily = new List<WeatherDaily>();
        var n = res.daily.time?.Length ?? 0;

        for (var i = 0; i < n; i++)
        {
            daily.Add(new WeatherDaily(
                DateUtc: DateTime.SpecifyKind(res.daily.time![i], DateTimeKind.Utc),
                TempMaxC: res.daily.temperature_2m_max![i],
                TempMinC: res.daily.temperature_2m_min![i],
                PrecipSumMm: res.daily.precipitation_sum![i],
                WeatherCodeMax: res.daily.weather_code![i]
            ));
        }

        return new WeatherForecastResponse(
            Location: location,
            Latitude: res.latitude,
            Longitude: res.longitude,
            Current: current,
            Daily: daily
        );
    }

    private sealed class ForecastResponse
    {
        public double latitude { get; set; }
        public double longitude { get; set; }
        public ForecastCurrent? current { get; set; }
        public ForecastDaily? daily { get; set; }
    }

    private sealed class ForecastCurrent
    {
        public DateTime time { get; set; }
        public double temperature_2m { get; set; }
        public double precipitation { get; set; }
        public int weather_code { get; set; }
        public double wind_speed_10m { get; set; }
    }

    private sealed class ForecastDaily
    {
        public DateTime[]? time { get; set; }
        public double[]? temperature_2m_max { get; set; }
        public double[]? temperature_2m_min { get; set; }
        public double[]? precipitation_sum { get; set; }
        public int[]? weather_code { get; set; }
    }
}
