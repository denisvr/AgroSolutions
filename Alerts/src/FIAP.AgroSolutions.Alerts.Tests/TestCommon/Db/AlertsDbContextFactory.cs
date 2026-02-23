using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.Alerts.Tests.TestCommon.Db;

public static class AlertsDbContextFactory
{
    public static AlertsDbContext Create(SqliteConnection connection)
    {
        var opts = new DbContextOptionsBuilder<AlertsDbContext>()
            .UseSqlite(connection)
            .EnableSensitiveDataLogging()
            .Options;

        var ctx = new AlertsDbContext(opts);
        ctx.Database.EnsureCreated();
        return ctx;
    }
}