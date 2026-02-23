using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using FluentAssertions;
using Moq;
using System.Text.Json;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Unit.Application.Services;

public class ReadingServiceTests
{
    private readonly Mock<IReadingRepository> _repo = new();
    private readonly Mock<IOutboxWriter> _outbox = new();
    private readonly Mock<IUnitOfWork> _uow = new();

    private ReadingService CreateSut() => new(_repo.Object, _outbox.Object, _uow.Object);

    [Fact]
    public async Task CreateAsync_FieldIdEmpty_ShouldThrow_AndNotPersist()
    {
        // Arrange
        var sut = CreateSut();
        var req = new CreateReadingRequest(Guid.Empty, 50m, 25m, 0m, DateTime.UtcNow);

        // Act
        var act = async () => await sut.CreateAsync(req, CancellationToken.None);

        // Assert
        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("*FieldId is required*");

        _repo.VerifyNoOtherCalls();
        _outbox.VerifyNoOtherCalls();
        _uow.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task CreateAsync_InvalidSoil_ShouldThrow()
    {
        // Arrange
        var sut = CreateSut();
        var req = new CreateReadingRequest(Guid.NewGuid(), 120m, 25m, 0m, DateTime.UtcNow);

        // Act
        var act = async () => await sut.CreateAsync(req, CancellationToken.None);

        // Assert
        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("*SoilMoisturePercent must be between 0 and 100*");
    }

    [Fact]
    public async Task CreateAsync_NegativeRain_ShouldThrow()
    {
        // Arrange
        var sut = CreateSut();
        var req = new CreateReadingRequest(Guid.NewGuid(), 50m, 25m, -1m, DateTime.UtcNow);

        // Act
        var act = async () => await sut.CreateAsync(req, CancellationToken.None);

        // Assert
        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("*RainMm must be >= 0*");
    }

    [Fact]
    public async Task CreateAsync_ShouldNormalizeUtc_PublishOutbox_AndCommitOnce()
    {
        // Arrange
        var sut = CreateSut();
        var fieldId = Guid.NewGuid();

        // MeasuredAtUtc vindo como Local (Kind != Utc)
        var local = DateTime.SpecifyKind(DateTime.Now, DateTimeKind.Local);

        var req = new CreateReadingRequest(fieldId, 55m, 26m, 1.2m, local);

        SensorReading? capturedReading = null;
        _repo.Setup(r => r.AddAsync(It.IsAny<SensorReading>(), It.IsAny<CancellationToken>()))
            .Callback<SensorReading, CancellationToken>((sr, _) => capturedReading = sr)
            .Returns(Task.CompletedTask);

        string? capturedType = null;
        string? capturedPayload = null;

        _outbox.Setup(o => o.EnqueueAsync(
                It.IsAny<string>(),
                It.IsAny<string>(),
                It.IsAny<DateTime>(),
                It.IsAny<CancellationToken>()))
            .Callback<string, string, DateTime, CancellationToken>((t, p, _, __) =>
            {
                capturedType = t;
                capturedPayload = p;
            })
            .Returns(Task.CompletedTask);

        _uow.Setup(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(1);

        // Act
        var res = await sut.CreateAsync(req, CancellationToken.None);

        // Assert
        capturedReading.Should().NotBeNull();
        capturedReading!.MeasuredAtUtc.Kind.Should().Be(DateTimeKind.Utc);

        capturedType.Should().Be("SensorReadingReceived");
        capturedPayload.Should().NotBeNull();

        // valida JSON básico do evento
        using var doc = JsonDocument.Parse(capturedPayload!);
        doc.RootElement.GetProperty("eventType").GetString().Should().Be("SensorReadingReceived");
        doc.RootElement.GetProperty("fieldId").GetGuid().Should().Be(fieldId);

        _uow.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }
}