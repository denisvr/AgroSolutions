using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Messaging;

namespace FIAP.AgroSolutions.Alerts.Infrastructure.Consumers;

/// <summary>
/// Entrega os eventos da fila de leituras, que chegam na ordem em que aconteceram.
/// Não contém regra de negócio.
/// </summary>
public sealed class SensorReadingHandler(AlertEngineService engine, IFieldStateRepository states)
    : IMessageHandler<SensorReadingReceivedEvent>
{
    public Task HandleAsync(SensorReadingReceivedEvent message, CancellationToken ct) =>
        message.EventType == "SensorReadingsCleared"
            ? states.ClearFieldAsync(message.FieldId, message.ClearedAtUtc, ct)
            : engine.ProcessAsync(message, ct);
}
