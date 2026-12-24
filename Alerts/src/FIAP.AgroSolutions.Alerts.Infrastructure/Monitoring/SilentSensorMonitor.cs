using FIAP.AgroSolutions.Alerts.Application.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace FIAP.AgroSolutions.Alerts.Infrastructure.Monitoring;

/// <summary>
/// Procura sensores sem leituras a cada minuto. A primeira verificação só vem depois de um período,
/// para a fila entregar antes o que ficou esperando enquanto o serviço estava parado.
/// Com duas instâncias ao mesmo tempo, o índice único recusa o segundo alerta.
/// </summary>
public sealed class SilentSensorMonitor(IServiceScopeFactory scopes, TimeProvider time, ILogger<SilentSensorMonitor> logger) : BackgroundService
{
    private static readonly TimeSpan Period = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        using var timer = new PeriodicTimer(Period, time);
        while (await timer.WaitForNextTickAsync(ct))
        {
            try
            {
                using var scope = scopes.CreateScope();
                await scope.ServiceProvider.GetRequiredService<SilentSensorService>()
                    .CheckAsync(time.GetUtcNow().UtcDateTime, ct);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                logger.LogError(ex, "A verificação de sensores sem leituras falhou. Nova tentativa no próximo período.");
            }
        }
    }
}
