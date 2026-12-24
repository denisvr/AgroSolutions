using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.SensorIngestion.Tests.TestCommon.Db;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Integration.Infrastructure;

public class DatabaseInitializerTests
{
    [Fact]
    public async Task Reports_what_it_did_through_the_application_log()
    {
        await using var db = new SqliteInMemoryDb();
        var log = new ListLoggerProvider();
        await using var services = new ServiceCollection()
            .AddLogging(b => b.AddProvider(log))
            .AddDbContext<IngestionDbContext>(o => o.UseSqlite(db.Connection))
            .BuildServiceProvider();

        // Marks every migration as applied: they are written for SQL Server and would not run here.
        using (var scope = services.CreateScope())
        {
            var context = scope.ServiceProvider.GetRequiredService<IngestionDbContext>();
            var history = context.GetService<IHistoryRepository>();
            await context.Database.ExecuteSqlRawAsync(history.GetCreateIfNotExistsScript());
            foreach (var migration in context.Database.GetMigrations())
            {
                await context.Database.ExecuteSqlRawAsync(history.GetInsertScript(new HistoryRow(migration, "10.0")));
            }
        }

        await DatabaseInitializer.EnsureDatabaseMigratedAsync(services);

        log.Messages.Should().Contain("Banco atualizado, nenhuma migration pendente");
    }

    private sealed class ListLoggerProvider : ILoggerProvider, ILogger
    {
        public List<string> Messages { get; } = [];

        public ILogger CreateLogger(string categoryName) => this;

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter) => Messages.Add(formatter(state, exception));

        public void Dispose()
        {
        }
    }
}
