using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Domain.Enums;
using FIAP.AgroSolutions.Messaging.Fields;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FIAP.AgroSolutions.Alerts.Api.Controllers;

[ApiController]
[Route("api/alerts")]
[Authorize]
public class AlertsResolutionController : ControllerBase
{
    private readonly IAlertRepository _alerts;
    private readonly IUnitOfWork _uow;
    private readonly IKnownFields _fields;

    public AlertsResolutionController(IAlertRepository alerts, IUnitOfWork uow, IKnownFields fields)
    {
        _alerts = alerts;
        _uow = uow;
        _fields = fields;
    }

    [HttpPost("{alertId:guid}/resolve")]
    public async Task<ActionResult<ResolveResponse>> ResolveById([FromRoute] Guid alertId, CancellationToken ct)
    {
        var alert = await _alerts.GetByIdAsync(alertId, ct);
        if (alert is null || !await _fields.IsOwnedByAsync(alert.FieldId, User.GetUserId(), ct))
        {
            return NotFound();
        }

        var now = DateTime.UtcNow;
        var count = await _alerts.ResolveAsync(alertId, now, ct);
        await _uow.SaveChangesAsync(ct);

        return Ok(new ResolveResponse(count, now));
    }

    [HttpPost("resolve/by-type")]
    [OwnedField]
    public async Task<ActionResult<ResolveResponse>> ResolveByType([FromQuery, NotEmpty] Guid fieldId, [FromQuery] AlertType type, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var count = await _alerts.ResolveActiveByTypeAsync(fieldId, type, now, ct);
        await _uow.SaveChangesAsync(ct);

        return Ok(new ResolveResponse(count, now));
    }

    [HttpPost("resolve/all")]
    [OwnedField]
    public async Task<ActionResult<ResolveResponse>> ResolveAll([FromQuery, NotEmpty] Guid fieldId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        var count = await _alerts.ResolveAllActiveAsync(fieldId, now, ct);
        await _uow.SaveChangesAsync(ct);

        return Ok(new ResolveResponse(count, now));
    }
}