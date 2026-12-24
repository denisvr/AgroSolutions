using FIAP.AgroSolutions.Messaging.Fields;
using FIAP.AgroSolutions.SensorIngestion.Api.Authentication;
using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace FIAP.AgroSolutions.SensorIngestion.Api.Controllers;

/// <summary>
/// Controller responsável por receber leituras de sensores.
///
/// Este é o principal ponto de entrada de dados do sistema:
/// todas as medições ambientais passam por aqui antes de serem
/// publicadas para processamento de alertas.
/// </summary>
[ApiController]
[Route("api/readings")]
public class ReadingsController : ControllerBase
{
    private readonly ReadingService _service;
    private readonly IKnownFields _fields;

    public ReadingsController(ReadingService service, IKnownFields fields)
    {
        _service = service;
        _fields = fields;
    }

    /// <summary>
    /// Recebe uma nova leitura de sensor e a registra no sistema.
    ///
    /// Após o registro, a leitura é publicada para processamento
    /// assíncrono pelo serviço de alertas.
    /// Quem manda é o produtor dono do talhão, com o seu login, ou o sensor, com a chave do talhão.
    /// Reenviar uma leitura já gravada (mesmo instante e valores) responde 200 com a gravada.
    /// </summary>
    [HttpPost]
    [Authorize(Policy = SensorKeyAuthentication.ReadingSender)]
    [ProducesResponseType(typeof(ReadingResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ReadingResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ReadingResponse>> Create([FromBody] CreateReadingRequest req, CancellationToken ct)
    {
        // A chave de um sensor já foi conferida no login e vale só para o talhão dela.
        var allowed = User.GetSensorFieldId() is { } sensorField
            ? sensorField == req.FieldId
            : await _fields.IsOwnedByAsync(req.FieldId, User.GetUserId(), ct);
        if (!allowed)
        {
            return NotFound();
        }

        var (reading, repeated) = await _service.CreateAsync(req, ct);
        if (repeated)
        {
            return Ok(reading);
        }

        // Retorna 201 Created com referência ao campo associado
        return CreatedAtAction(
            nameof(GetByField),
            new { fieldId = reading.FieldId },
            reading);
    }

    /// <summary>
    /// Retorna o histórico de leituras de um campo agrícola.
    ///
    /// Pode ser filtrado por período (fromUtc / toUtc) e limitado
    /// por quantidade para evitar retornos muito grandes.
    /// </summary>
    [HttpGet]
    [Authorize]
    [OwnedField]
    [ProducesResponseType(typeof(List<ReadingResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<List<ReadingResponse>>> GetByField([FromQuery, NotEmpty] Guid fieldId, [FromQuery] DateTime? fromUtc, [FromQuery] DateTime? toUtc, [FromQuery] int take = 200, CancellationToken ct = default)
    {
        var list = await _service.GetByFieldAsync(fieldId, fromUtc, toUtc, take, ct);
        return Ok(list);
    }
}