using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using System.Text.Json;

namespace FIAP.AgroSolutions.SensorIngestion.Application.Services;

/// <summary>
/// Serviço de aplicação responsável por:
/// 1) Salvar uma leitura de sensor (SensorReading).
/// 2) Registrar um evento "SensorReadingReceived" na Outbox.
///
/// A Outbox garante que o evento só será publicado se a gravação no banco também der certo
/// (evita “salvou no banco mas não avisou o Alerts”, ou “avisou mas não salvou”).
/// </summary>
public class ReadingService
{
    private readonly IReadingRepository _readings;
    private readonly IOutboxWriter _outbox;
    private readonly IUnitOfWork _uow;

    public ReadingService(IReadingRepository readings, IOutboxWriter outbox, IUnitOfWork uow)
    {
        _readings = readings;
        _outbox = outbox;
        _uow = uow;
    }

    /// <summary>
    /// Cria uma leitura (persistência) e também agenda o evento para o RabbitMQ via Outbox.
    ///
    /// Fluxo mental simples:
    /// "Chegou uma leitura -> salva -> escreve evento -> commit"
    ///
    /// Uma repetida (mesmo talhão, instante e valores) é um reenvio do sensor que não ouviu a resposta:
    /// devolve a gravada, sem salvar nem publicar. Os sensores de um talhão dividem a chave, então
    /// valores diferentes no mesmo instante são leituras diferentes.
    /// </summary>
    public async Task<ReadingResult> CreateAsync(CreateReadingRequest req, CancellationToken ct)
    {
        // MeasuredAtUtc = quando o sensor mediu.
        // ReceivedAtUtc = quando nosso sistema recebeu (agora).
        var reading = new SensorReading
        {
            FieldId = req.FieldId,
            SoilMoisturePercent = Round(req.SoilMoisturePercent),
            TemperatureC = Round(req.TemperatureC),
            RainMm = Round(req.RainMm),
            MeasuredAtUtc = req.MeasuredAtUtc.ToUtc(),
            ReceivedAtUtc = DateTime.UtcNow
        };

        if (await _readings.FindSameAsync(reading, ct) is { } existing)
        {
            return new ReadingResult(ToResponse(existing), Repeated: true);
        }

        // 1) Persistimos a leitura no banco do SensorIngestion
        await _readings.AddAsync(reading, ct);

        // 2) Criamos o "contrato" do evento que o Alerts consome.
        //    Atenção: nomes em camelCase porque é JSON e você já está padronizando assim.
        var evt = new
        {
            eventType = "SensorReadingReceived",
            readingId = reading.Id,
            fieldId = reading.FieldId,
            soilMoisturePercent = reading.SoilMoisturePercent,
            temperatureC = reading.TemperatureC,
            rainMm = reading.RainMm,
            measuredAtUtc = reading.MeasuredAtUtc,
            receivedAtUtc = reading.ReceivedAtUtc
        };

        // 3) Outbox: grava o evento no banco (para um publisher publicar depois).
        await _outbox.EnqueueAsync(
            type: "SensorReadingReceived",
            payload: JsonSerializer.Serialize(evt),
            occurredAtUtc: reading.ReceivedAtUtc,
            ct: ct
        );

        // 4) Commit único: leitura + outbox no mesmo "SaveChanges"
        try
        {
            await _uow.SaveChangesAsync(ct);
        }
        catch (Exception) when (!ct.IsCancellationRequested)
        {
            // Dois envios ao mesmo tempo: o índice único recusa o segundo, que responde como repetido.
            _uow.DiscardChanges();
            if (await _readings.FindSameAsync(reading, ct) is not { } saved)
            {
                throw;
            }

            return new ReadingResult(ToResponse(saved), Repeated: true);
        }

        return new ReadingResult(ToResponse(reading), Repeated: false);
    }

    /// <summary>
    /// Apaga as leituras do talhão e avisa o Alerts pela mesma fila das leituras, para manter a ordem.
    /// Exclusão e evento vão no mesmo commit.
    /// </summary>
    public async Task ClearFieldAsync(Guid fieldId, CancellationToken ct)
    {
        await _readings.DeleteByFieldAsync(fieldId, ct);

        // Vai no evento para o Alerts não apagar, numa reentrega, o que chegou depois.
        var clearedAtUtc = DateTime.UtcNow;

        await _outbox.EnqueueAsync(
            type: "SensorReadingsCleared",
            payload: JsonSerializer.Serialize(new { eventType = "SensorReadingsCleared", fieldId, clearedAtUtc }),
            occurredAtUtc: clearedAtUtc,
            ct: ct
        );

        await _uow.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Consulta leituras de um Field.
    /// Útil para debug e demo: confirmar que o simulador realmente gerou histórico.
    /// </summary>
    public async Task<List<ReadingResponse>> GetByFieldAsync(
        Guid fieldId,
        DateTime? fromUtc,
        DateTime? toUtc,
        int take,
        CancellationToken ct)
    {
        // limite pra não matar a API por acidente (Postman/Front)
        take = take <= 0 ? 200 : Math.Min(take, 2000);

        var list = await _readings.GetByFieldAsync(fieldId, fromUtc, toUtc, take, ct);

        return list
            .OrderByDescending(x => x.MeasuredAtUtc)
            .Select(ToResponse)
            .ToList();
    }

    // As colunas guardam duas casas: o evento, o banco e a comparação usam o mesmo número.
    private static decimal Round(decimal value) => decimal.Round(value, 2, MidpointRounding.AwayFromZero);

    private static ReadingResponse ToResponse(SensorReading x) => new(
        x.Id, x.FieldId, x.SoilMoisturePercent, x.TemperatureC, x.RainMm, x.MeasuredAtUtc, x.ReceivedAtUtc);
}
