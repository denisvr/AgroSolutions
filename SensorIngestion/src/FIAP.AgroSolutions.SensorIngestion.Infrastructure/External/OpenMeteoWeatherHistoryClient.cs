using FIAP.AgroSolutions.SensorIngestion.Application;
using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using System.Globalization;
using System.Text.Json;

namespace FIAP.AgroSolutions.SensorIngestion.Infrastructure.External;

public sealed class OpenMeteoWeatherHistoryClient : IWeatherHistoryClient
{
    private readonly HttpClient _http;

    public OpenMeteoWeatherHistoryClient(HttpClient http) => _http = http;

    public async Task<OpenMeteoArchiveResponse> GetArchiveAsync(decimal lat, decimal lon, DateOnly start, DateOnly end, CancellationToken ct)
    {
        var url =
            $"v1/archive?latitude={lat.ToString(CultureInfo.InvariantCulture)}" +
            $"&longitude={lon.ToString(CultureInfo.InvariantCulture)}" +
            $"&start_date={start:yyyy-MM-dd}&end_date={end:yyyy-MM-dd}" +
            $"&hourly=temperature_2m,precipitation" +
            $"&timezone=UTC";

        using var resp = await _http.GetAsync(url, ct);
        resp.EnsureSuccessStatusCode();

        var json = await resp.Content.ReadAsStringAsync(ct);

        try
        {
            return JsonSerializer.Deserialize<OpenMeteoArchiveResponse>(json, new JsonSerializerOptions { PropertyNameCaseInsensitive = true }) ?? new OpenMeteoArchiveResponse();
        }
        catch (JsonException ex)
        {
            throw new WeatherProviderException("The weather history is not valid JSON.", ex);
        }
    }
}