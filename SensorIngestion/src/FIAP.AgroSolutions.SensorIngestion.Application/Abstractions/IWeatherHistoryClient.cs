using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;

namespace FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;

public interface IWeatherHistoryClient
{
    Task<OpenMeteoArchiveResponse> GetArchiveAsync(
        decimal lat, decimal lon,
        DateOnly start, DateOnly end,
        CancellationToken ct);
}