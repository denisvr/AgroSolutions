using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Outbox;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;
using FIAP.AgroSolutions.SensorIngestion.Tests.TestCommon.Db;
using FluentAssertions;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Integration.Application.Services;

public class ReadingServiceIntegrationTests
{
    [Fact]
    public async Task CreateAsync_ShouldPersistReading_AndOutboxMessage_InSameCommit()
    {
        // Arrange
        await using var db = new SqliteInMemoryDb();
        using var ctx = IngestionDbContextFactory.Create(db.Connection);

        var repo = new ReadingRepository(ctx);
        var outbox = new OutboxWriter(ctx);

        // ctx implementa IUnitOfWork
        var sut = new ReadingService(repo, outbox, ctx);

        var req = new CreateReadingRequest(
            FieldId: Guid.NewGuid(),
            SoilMoisturePercent: 55m,
            TemperatureC: 26m,
            RainMm: 1.2m,
            MeasuredAtUtc: DateTime.UtcNow);

        // Act
        var created = await sut.CreateAsync(req, CancellationToken.None);

        // Assert
        var readingsCount = ctx.SensorReadings.Count();
        var outboxCount = ctx.OutboxMessages.Count();

        readingsCount.Should().Be(1);
        outboxCount.Should().Be(1);

        var msg = ctx.OutboxMessages.Single();
        msg.Type.Should().Be("SensorReadingReceived");
        msg.Payload.Should().Contain(created.FieldId.ToString());
    }
}