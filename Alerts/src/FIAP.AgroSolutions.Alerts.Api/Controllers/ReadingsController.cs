using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.ComponentModel.DataAnnotations;

namespace FIAP.AgroSolutions.Alerts.Api.Controllers;

[ApiController]
[Route("api/readings")]
[Authorize]
[OwnedField]
public class ReadingsController : ControllerBase
{
    private readonly IReadingsQuery _readings;

    public ReadingsController(IReadingsQuery readings) => _readings = readings;

    [HttpGet]
    public async Task<ActionResult<PagedResult<ReadingResponse>>> Get(
     [FromQuery, NotEmpty] Guid fieldId,
     [FromQuery] DateTime? fromUtc,
     [FromQuery] DateTime? toUtc,
     [FromQuery, Range(1, 1_000_000)] int page = 1,
     [FromQuery, Range(1, 2000)] int pageSize = 50,
     [FromQuery] ReadingsSort sort = ReadingsSort.MeasuredAtDesc,
     CancellationToken ct = default)
    {
        if (fromUtc is not null && toUtc is not null && toUtc <= fromUtc)
        {
            ModelState.AddModelError(nameof(toUtc), "toUtc must be after fromUtc.");
            return ValidationProblem();
        }

        var req = new ReadingsQueryRequest(fieldId, fromUtc, toUtc, page, pageSize, sort);

        return Ok(await _readings.GetByFieldPagedAsync(req, ct));
    }
}