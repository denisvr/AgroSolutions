using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;

namespace FIAP.AgroSolutions.SensorIngestion.Application.DTOs;

/// <summary>
/// Leitura enviada por um sensor. Os limites recusam só o que é fisicamente impossível:
/// a temperatura do ar vai de -90 a 60 °C, e 2.000 mm é mais do que já choveu em um dia.
/// Todo valor é obrigatório no JSON; sem isso, uma umidade ausente viraria 0% e um alerta de seca.
/// </summary>
public record CreateReadingRequest(
    [property: JsonRequired] Guid FieldId,
    [property: JsonRequired] [Range(0d, 100d)] decimal SoilMoisturePercent,
    [property: JsonRequired] [Range(-90d, 60d)] decimal TemperatureC,
    [property: JsonRequired] [Range(0d, 2000d)] decimal RainMm,
    [property: JsonRequired] DateTime MeasuredAtUtc) : IValidatableObject
{
    // O relógio de um sensor pode estar um pouco adiantado.
    private static readonly TimeSpan ClockTolerance = TimeSpan.FromMinutes(5);

    public IEnumerable<ValidationResult> Validate(ValidationContext context)
    {
        if (FieldId == Guid.Empty)
        {
            yield return new("The FieldId field is required.", [nameof(FieldId)]);
        }

        if (MeasuredAtUtc == default)
        {
            yield return new("The MeasuredAtUtc field is required.", [nameof(MeasuredAtUtc)]);
        }
        else if (MeasuredAtUtc.ToUtc() > DateTime.UtcNow + ClockTolerance)
        {
            yield return new("The field MeasuredAtUtc must not be in the future.", [nameof(MeasuredAtUtc)]);
        }
    }
}

public record ReadingResponse(Guid Id, Guid FieldId, decimal SoilMoisturePercent, decimal TemperatureC, decimal RainMm, DateTime MeasuredAtUtc, DateTime ReceivedAtUtc);

/// <param name="Repeated">A leitura já estava gravada: é um reenvio, e nada foi salvo.</param>
public record ReadingResult(ReadingResponse Reading, bool Repeated);