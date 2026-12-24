using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;

public static class DatabaseInitializer
{
    public static async Task EnsureDatabaseMigratedAsync(IServiceProvider services)
    {
        const int maxRetries = 10;
        const int delaySeconds = 6;
        var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(DatabaseInitializer).FullName!);

        for (int attempt = 1; attempt <= maxRetries; attempt++)
        {
            try
            {
                using var scope = services.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<IngestionDbContext>();
                var creator = db.GetService<IRelationalDatabaseCreator>();

                if (!await creator.ExistsAsync())
                {
                    logger.LogWarning("SensorIngestionDb não existe. Criando...");
                    await creator.CreateAsync();
                }

                var pending = await db.Database.GetPendingMigrationsAsync();
                if (pending.Any())
                {
                    logger.LogInformation("Aplicando {Count} migrations pendentes...", pending.Count());
                    await db.Database.MigrateAsync();
                    logger.LogInformation("Migrations aplicadas com sucesso");
                }
                else
                {
                    logger.LogInformation("Banco atualizado, nenhuma migration pendente");
                }

                return;
            }
            catch (Exception ex) when (attempt < maxRetries)
            {
                logger.LogWarning(ex, "Tentativa {Attempt}/{Max} falhou. Aguardando {Delay}s...",
                    attempt, maxRetries, delaySeconds);
                await Task.Delay(TimeSpan.FromSeconds(delaySeconds));
            }
        }

        throw new InvalidOperationException("Não foi possível migrar o banco após várias tentativas.");
    }
}