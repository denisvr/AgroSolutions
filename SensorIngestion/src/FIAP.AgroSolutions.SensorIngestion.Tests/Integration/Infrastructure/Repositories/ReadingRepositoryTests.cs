using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;
using FIAP.AgroSolutions.SensorIngestion.Tests.TestCommon.Db;
using FluentAssertions;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Integration.Infrastructure.Repositories;

public class ReadingRepositoryTests
{
    [Fact]
    public async Task GetLastByFieldAsync_ShouldReturnMostRecentByMeasuredAtUtc()
    {
        // Arrange
        await using var db = new SqliteInMemoryDb();
        using var ctx = IngestionDbContextFactory.Create(db.Connection);

        var repo = new ReadingRepository(ctx);

        var fieldId = Guid.NewGuid();
        var t1 = DateTime.UtcNow.AddHours(-3);
        var t2 = DateTime.UtcNow.AddHours(-2);
        var t3 = DateTime.UtcNow.AddHours(-1);

        ctx.SensorReadings.AddRange(
            new SensorReading { FieldId = fieldId, MeasuredAtUtc = t1, ReceivedAtUtc = t1, SoilMoisturePercent = 10, TemperatureC = 20, RainMm = 0 },
            new SensorReading { FieldId = fieldId, MeasuredAtUtc = t2, ReceivedAtUtc = t2, SoilMoisturePercent = 20, TemperatureC = 20, RainMm = 0 },
            new SensorReading { FieldId = fieldId, MeasuredAtUtc = t3, ReceivedAtUtc = t3, SoilMoisturePercent = 30, TemperatureC = 20, RainMm = 0 }
        );

        await ctx.SaveChangesAsync();

        // Act
        var last = await repo.GetLastByFieldAsync(fieldId, CancellationToken.None);

        // Assert
        last.Should().NotBeNull();
        last!.MeasuredAtUtc.Should().Be(t3);
    }

    [Fact]
    public async Task GetLastBeforeAsync_ShouldReturnNearestPrevious()
    {
        // Arrange
        await using var db = new SqliteInMemoryDb();
        using var ctx = IngestionDbContextFactory.Create(db.Connection);

        var repo = new ReadingRepository(ctx);

        var fieldId = Guid.NewGuid();
        var t1 = DateTime.UtcNow.AddHours(-3);
        var t2 = DateTime.UtcNow.AddHours(-2);
        var t3 = DateTime.UtcNow.AddHours(-1);

        ctx.SensorReadings.AddRange(
            new SensorReading { FieldId = fieldId, MeasuredAtUtc = t1, ReceivedAtUtc = t1, SoilMoisturePercent = 10, TemperatureC = 20, RainMm = 0 },
            new SensorReading { FieldId = fieldId, MeasuredAtUtc = t2, ReceivedAtUtc = t2, SoilMoisturePercent = 20, TemperatureC = 20, RainMm = 0 },
            new SensorReading { FieldId = fieldId, MeasuredAtUtc = t3, ReceivedAtUtc = t3, SoilMoisturePercent = 30, TemperatureC = 20, RainMm = 0 }
        );

        await ctx.SaveChangesAsync();

        // Act
        var found = await repo.GetLastBeforeAsync(fieldId, t3, CancellationToken.None);

        // Assert
        found.Should().NotBeNull();
        found!.MeasuredAtUtc.Should().Be(t2);
    }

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
}