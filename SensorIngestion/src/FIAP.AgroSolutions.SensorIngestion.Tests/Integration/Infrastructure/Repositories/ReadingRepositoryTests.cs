using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;
using FIAP.AgroSolutions.SensorIngestion.Tests.TestCommon.Db;
using FluentAssertions;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Integration.Infrastructure.Repositories;

public class ReadingRepositoryTests
{
    [Fact]
    public async Task GetByFieldAsync_ShouldApplyFilters_OrderDesc_AndTake()
    {
        // Arrange
        await using var db = new SqliteInMemoryDb();
        using var ctx = IngestionDbContextFactory.Create(db.Connection);

        var repo = new ReadingRepository(ctx);

        var fieldId = Guid.NewGuid();
        var baseT = DateTime.UtcNow.AddDays(-1);

        // 10 leituras
        for (int i = 0; i < 10; i++)
        {
            var t = baseT.AddMinutes(i);
            ctx.SensorReadings.Add(new SensorReading
            {
                FieldId = fieldId,
                MeasuredAtUtc = t,
                ReceivedAtUtc = t,
                SoilMoisturePercent = 50,
                TemperatureC = 25,
                RainMm = 0
            });
        }

        await ctx.SaveChangesAsync();

        var from = baseT.AddMinutes(3);
        var to = baseT.AddMinutes(8);

        // Act
        var res = await repo.GetByFieldAsync(fieldId, fromUtc: from, toUtc: to, take: 3, ct: CancellationToken.None);

        // Assert
        res.Should().HaveCount(3);
        res.Should().BeInDescendingOrder(x => x.MeasuredAtUtc);
        res.All(x => x.MeasuredAtUtc >= from && x.MeasuredAtUtc <= to).Should().BeTrue();
    }

    [Fact]
    public async Task DeleteByFieldAsync_ShouldRemoveOnlyTheReadingsOfThatField_OnCommit()
    {
        await using var db = new SqliteInMemoryDb();
        await using var ctx = IngestionDbContextFactory.Create(db.Connection);
        var repo = new ReadingRepository(ctx);
        var fieldId = Guid.NewGuid();
        var other = Guid.NewGuid();
        ctx.SensorReadings.AddRange(
            new SensorReading { FieldId = fieldId, MeasuredAtUtc = DateTime.UtcNow },
            new SensorReading { FieldId = other, MeasuredAtUtc = DateTime.UtcNow });
        await ctx.SaveChangesAsync();

        await repo.DeleteByFieldAsync(fieldId, CancellationToken.None);
        ctx.SensorReadings.Count().Should().Be(2);
        await ctx.SaveChangesAsync();

        ctx.SensorReadings.Select(x => x.FieldId).Should().Equal(other);
    }
}
