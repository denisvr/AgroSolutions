using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FIAP.AgroSolutions.Alerts.Api.Controllers;

[ApiController]
[Route("api/fields")]
[Authorize]
public class FieldsController : ControllerBase
{
    private readonly AlertsQueryService _service;

    public FieldsController(AlertsQueryService service) => _service = service;

    /// <summary>Status de todos os talhões do usuário autenticado.</summary>
    [HttpGet("status")]
    public async Task<ActionResult<List<FieldStatusResponse>>> GetAllStatuses(CancellationToken ct)
    {
        return Ok(await _service.GetFieldStatusesAsync(User.GetUserId(), ct));
    }

    [HttpGet("{fieldId:guid}/status")]
    [OwnedField]
    public async Task<ActionResult<FieldStatusResponse>> GetStatus(Guid fieldId, CancellationToken ct)
    {
        return Ok(await _service.GetFieldStatusAsync(fieldId, ct));
    }
}