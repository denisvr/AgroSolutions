using FIAP.AgroSolutions.Farm.Api.Security;
using FIAP.AgroSolutions.Farm.Application.Abstractions;
using FIAP.AgroSolutions.Farm.Application.DTOs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FIAP.AgroSolutions.Farm.Api.Controllers;

[ApiController]
[Route("api/weather")]
[Authorize]
public sealed class WeatherController : ControllerBase
{
    private readonly IWeatherQueryService _service;

    public WeatherController(IWeatherQueryService service) => _service = service;

    [HttpGet("field/{fieldId:guid}")]
    public async Task<ActionResult<WeatherForecastResponse>> GetByField(Guid fieldId, CancellationToken ct)
    {
        var userId = UserContext.GetUserId(HttpContext);

        var data = await _service.GetForecastByFieldAsync(userId, fieldId, ct);

        if (data is null)
        {
            return NotFound("Weather unavailable for this field");
        }

        return Ok(data);
    }
}