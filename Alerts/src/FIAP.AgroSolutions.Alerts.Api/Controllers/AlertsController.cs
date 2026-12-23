using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FIAP.AgroSolutions.Alerts.Api.Controllers;

[ApiController]
[Route("api/alerts")]
[Authorize]
public class AlertsController : ControllerBase
{
    private readonly AlertsQueryService _service;
    private readonly AlertsCommandService _commands;

    public AlertsController(AlertsQueryService service, AlertsCommandService commands)
    {
        _service = service;
        _commands = commands;
    }

    [HttpGet]
    public async Task<ActionResult<List<AlertResponse>>> GetByField([FromQuery, NotEmpty] Guid fieldId, CancellationToken ct)
    {
        return Ok(await _service.GetAlertsByFieldAsync(fieldId, ct));
    }
}