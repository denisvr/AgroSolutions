using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Migrations;
using FIAP.AgroSolutions.SensorIngestion.Tests.TestCommon.Db;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations.Operations;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Integration.Infrastructure;

public class UniqueReadingMigrationTests
{
    [Fact]
    public async Task Deletes_only_the_exact_repeats_and_keeps_the_first_received()
    {
        await using var db = new SqliteInMemoryDb();
        await using var ctx = IngestionDbContextFactory.Create(db.Connection);
        // Como o banco estava antes da migração: sem o índice único.
        await ctx.Database.ExecuteSqlRawAsync(
            "DROP INDEX IX_SensorReadings_FieldId_MeasuredAtUtc_SoilMoisturePercent_TemperatureC_RainMm");

        var first = Reading(receivedSecond: 1);
        var otherValue = Reading(receivedSecond: 2, rain: 5m);
        var otherField = Reading(receivedSecond: 3);
        otherField.FieldId = Guid.NewGuid();
        ctx.SensorReadings.AddRange(Reading(receivedSecond: 4), first, Reading(receivedSecond: 5), otherValue, otherField);
        await ctx.SaveChangesAsync();

        // Só o SQL escrito à mão: o resto da migração é do SQL Server.
        foreach (var operation in new UniqueReading().UpOperations.OfType<SqlOperation>())
        {
            await ctx.Database.ExecuteSqlRawAsync(operation.Sql);
        }

        var kept = await ctx.SensorReadings.AsNoTracking().Select(r => r.Id).ToListAsync();
        kept.Should().BeEquivalentTo([first.Id, otherValue.Id, otherField.Id]);
    }

    private static readonly Guid FieldId = Guid.NewGuid();

    private static SensorReading Reading(int receivedSecond, decimal rain = 0m) => new()
    {
        FieldId = FieldId,
        SoilMoisturePercent = 55m,
        TemperatureC = 26m,
        RainMm = rain,
        MeasuredAtUtc = new DateTime(2026, 3, 1, 12, 0, 0, DateTimeKind.Utc),
        ReceivedAtUtc = new DateTime(2026, 3, 1, 12, 1, receivedSecond, DateTimeKind.Utc)
    };
}
