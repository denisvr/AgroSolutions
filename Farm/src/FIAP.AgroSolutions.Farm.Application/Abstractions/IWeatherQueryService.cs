using FIAP.AgroSolutions.Farm.Application.DTOs;

namespace FIAP.AgroSolutions.Farm.Application.Abstractions;

public interface IWeatherQueryService
{
    Task<WeatherForecastResponse?> GetForecastByFieldAsync(Guid ownerUserId, Guid fieldId, CancellationToken ct);
}
