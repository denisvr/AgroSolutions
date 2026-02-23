using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Infrastructure.Queries;
using FIAP.AgroSolutions.Alerts.Tests.TestCommon.Db;
using FluentAssertions;

namespace FIAP.AgroSolutions.Alerts.Tests.Integration.Infrastructure.Queries;

public class SensorReadingsQueryTests
{
    [Fact]
    public async Task GetPagedAsync_ShouldApplyPagingAndOrderDesc()
    {
        await using var db = new SqliteInMemoryDb();
        await using var ctx = AlertsDbContextFactory.Create(db.Connection);

        var fieldId = Guid.NewGuid();
        var baseTime = DateTime.UtcNow.AddHours(-1);

        for (var i = 0; i < 30; i++)
        {
            ctx.SensorReadings.Add(new SensorReading
            {
                FieldId = fieldId,
                SoilMoisturePercent = 50,
                TemperatureC = 25,
                RainMm = 0,
                MeasuredAtUtc = baseTime.AddMinutes(i),
                ReceivedAtUtc = baseTime.AddMinutes(i).AddSeconds(10)
            });
        }

        await ctx.SaveChangesAsync();

        var q = new SensorReadingsQuery(ctx);

        var (items, total) = await q.GetPagedAsync(fieldId, null, null, page: 2, pageSize: 10, CancellationToken.None);

        total.Should().Be(30);
        items.Should().HaveCount(10);

        // ordem desc => page 1 pega os últimos, page 2 pega os anteriores
        items[0].MeasuredAtUtc.Should().BeAfter(items[^1].MeasuredAtUtc);
    }

    [Fact]
    public async Task GetStats24hAsync_WhenNoReadings_ShouldReturnZero()
    {
        await using var db = new SqliteInMemoryDb();
        await using var ctx = AlertsDbContextFactory.Create(db.Connection);

        var q = new SensorReadingsQuery(ctx);

        var (count, avgDelay) = await q.GetStats24hAsync(Guid.NewGuid(), DateTime.UtcNow, CancellationToken.None);

        count.Should().Be(0);
        avgDelay.Should().Be(0);
    }
}