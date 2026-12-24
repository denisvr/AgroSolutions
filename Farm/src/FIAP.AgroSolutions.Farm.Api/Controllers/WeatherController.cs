using FIAP.AgroSolutions.Farm.Application;
using FIAP.AgroSolutions.Farm.Application.Abstractions;
using FIAP.AgroSolutions.Farm.Application.DTOs;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FIAP.AgroSolutions.Farm.Api.Controllers;

[ApiController]
[Route("api/weather")]
[Authorize]
public sealed class WeatherController : ControllerBase
{
    private readonly IWeatherQueryService _service;

    private readonly ILogger<WeatherController> _logger;

    public WeatherController(IWeatherQueryService service, ILogger<WeatherController> logger)
    {
        _service = service;
        _logger = logger;
    }

    [HttpGet("field/{fieldId:guid}")]
    public async Task<ActionResult<WeatherForecastResponse>> GetByField(Guid fieldId, CancellationToken ct)
    {
        var userId = User.GetUserId();

        WeatherForecastResponse? data;
        try
        {
            data = await _service.GetForecastByFieldAsync(userId, fieldId, ct);
        }
        // Erro HTTP, rede, timeout ou resposta inútil do provedor. Cancelamento pelo chamador não entra aqui.
        catch (Exception ex) when (ex is HttpRequestException or WeatherProviderException
            || ex is TaskCanceledException && !ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "O Open-Meteo não respondeu.");
            return Problem(statusCode: StatusCodes.Status503ServiceUnavailable,
                detail: "O serviço de previsão do tempo não respondeu.");
        }

        if (data is null)
        {
            return Problem(statusCode: StatusCodes.Status404NotFound, detail: "Weather unavailable for this field");
        }

        return Ok(data);
    }
}