using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FIAP.AgroSolutions.SensorIngestion.Api.Controllers;

/// <summary>A chave com que os sensores de um talhão mandam leituras. Só o dono do talhão a administra.</summary>
[ApiController]
[Route("api/fields/{fieldId:guid}/sensor-key")]
[Authorize]
[OwnedField]
public class SensorKeyController(SensorKeyService keys) : ControllerBase
{
    /// <summary>Diz se o talhão tem chave e quando ela foi usada. A chave não é devolvida.</summary>
    [HttpGet]
    [ProducesResponseType(typeof(SensorKeyStatusResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<SensorKeyStatusResponse>> Get(Guid fieldId, CancellationToken ct) =>
        await keys.GetAsync(fieldId, ct);

    /// <summary>Cria a chave, ou troca a que existe. A resposta é a única vez que a chave aparece.</summary>
    [HttpPost]
    [ProducesResponseType(typeof(CreatedSensorKeyResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CreatedSensorKeyResponse>> Create(Guid fieldId, CancellationToken ct)
    {
        var created = await keys.CreateAsync(fieldId, ct);
        Response.Headers.CacheControl = "no-store";
        return StatusCode(StatusCodes.Status201Created, created);
    }

    /// <summary>Apaga a chave. Os sensores que a usam param de ser aceitos.</summary>
    [HttpDelete]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(Guid fieldId, CancellationToken ct)
    {
        await keys.DeleteAsync(fieldId, ct);
        return NoContent();
    }
}
