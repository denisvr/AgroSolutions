using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Messaging;

namespace FIAP.AgroSolutions.Alerts.Infrastructure.Consumers;

/// <summary>Entrega cada leitura ao motor de alertas. Não contém regra de negócio.</summary>
public sealed class SensorReadingHandler(AlertEngineService engine) : IMessageHandler<SensorReadingReceivedEvent>
{
    public Task HandleAsync(SensorReadingReceivedEvent message, CancellationToken ct) => engine.ProcessAsync(message, ct);
}
