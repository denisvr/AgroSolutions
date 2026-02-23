using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.TestCommon.Db;

public static class IngestionDbContextFactory
{
    public static IngestionDbContext Create(SqliteConnection connection)
    {
        var options = new DbContextOptionsBuilder<IngestionDbContext>()
            .UseSqlite(connection)
            .EnableSensitiveDataLogging()
            .Options;

        var ctx = new IngestionDbContext(options);
        ctx.Database.EnsureCreated();
        return ctx;
    }
}