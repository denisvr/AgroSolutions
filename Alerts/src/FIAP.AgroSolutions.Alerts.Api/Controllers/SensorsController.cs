using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.ComponentModel.DataAnnotations;

namespace FIAP.AgroSolutions.Alerts.Api.Controllers;

[ApiController]
[Route("api/fields/{fieldId:guid}/sensor")]
[Authorize]
public class SensorsController : ControllerBase
{
    private readonly SensorsQueryService _svc;

    public SensorsController(SensorsQueryService svc) => _svc = svc;

    [HttpGet("summary")]
    public async Task<ActionResult<SensorSummaryResponse>> GetSummary([FromRoute] Guid fieldId, CancellationToken ct)
    {
        if (fieldId == Guid.Empty)
        {
            return BadRequest("fieldId is required");
        }

        return Ok(await _svc.GetSummaryAsync(fieldId, ct));
    }

    [HttpGet("readings")]
    public async Task<ActionResult<PagedResponse<SensorReadingResponse>>> GetReadings(
        [FromRoute] Guid fieldId,
        [FromQuery] DateTime? fromUtc,
        [FromQuery] DateTime? toUtc,
        [FromQuery, Range(1, 1_000_000)] int page = 1,
        [FromQuery, Range(1, 200)] int pageSize = 25,
        CancellationToken ct = default)
    {
        if (fieldId == Guid.Empty)
        {
            return BadRequest("fieldId is required");
        }

        return Ok(await _svc.GetReadingsAsync(fieldId, fromUtc, toUtc, page, pageSize, ct));
    }

    [HttpGet("series")]
    public async Task<ActionResult<SensorSeriesResponse>> GetSeries(
        [FromRoute] Guid fieldId,
        [FromQuery] DateTime fromUtc,
        [FromQuery] DateTime toUtc,
        [FromQuery] int bucketMinutes = 15,
        CancellationToken ct = default)
    {
        if (fieldId == Guid.Empty)
        {
            return BadRequest("fieldId is required");
        }

        if (fromUtc == default || toUtc == default)
        {
            return BadRequest("fromUtc and toUtc are required");
        }

        if (toUtc <= fromUtc)
        {
            return BadRequest("toUtc must be > fromUtc");
        }

        return Ok(await _svc.GetSeriesAsync(fieldId, EnsureUtc(fromUtc), EnsureUtc(toUtc), bucketMinutes, ct));
    }

    private static DateTime EnsureUtc(DateTime dt) =>
        dt.Kind == DateTimeKind.Utc ? dt : DateTime.SpecifyKind(dt, DateTimeKind.Utc);
}