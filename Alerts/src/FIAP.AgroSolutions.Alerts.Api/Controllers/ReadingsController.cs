using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FIAP.AgroSolutions.Alerts.Api.Controllers;

[ApiController]
[Route("api/readings")]
[Authorize]
public class ReadingsController : ControllerBase
{
    private readonly IReadingsQuery _readings;

    public ReadingsController(IReadingsQuery readings) => _readings = readings;

    [HttpGet]
    public async Task<ActionResult<PagedResult<ReadingResponse>>> Get(
     [FromQuery] Guid fieldId,
     [FromQuery] DateTime? fromUtc,
     [FromQuery] DateTime? toUtc,
     [FromQuery] int page = 1,
     [FromQuery] int pageSize = 50,
     [FromQuery] ReadingsSort sort = ReadingsSort.MeasuredAtDesc,
     CancellationToken ct = default)
    {
        if (fieldId == Guid.Empty)
        {
            return BadRequest("fieldId is required");
        }

        if (fromUtc is not null && toUtc is not null && toUtc <= fromUtc)
        {
            return BadRequest("toUtc must be > fromUtc");
        }

        var req = new ReadingsQueryRequest(fieldId, fromUtc, toUtc, page, pageSize, sort);

        return Ok(await _readings.GetByFieldPagedAsync(req, ct));
    }

}
