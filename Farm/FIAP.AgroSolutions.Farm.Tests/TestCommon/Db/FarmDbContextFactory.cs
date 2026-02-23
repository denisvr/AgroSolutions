using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.Farm.Tests.TestCommon.Db;

public static class FarmDbContextFactory
{
    public static FarmDbContext Create(SqliteConnection connection)
    {
        var options = new DbContextOptionsBuilder<FarmDbContext>()
            .UseSqlite(connection)
            .EnableSensitiveDataLogging()
            .Options;

        var ctx = new FarmDbContext(options);
        ctx.Database.EnsureCreated();
        return ctx;
    }
}