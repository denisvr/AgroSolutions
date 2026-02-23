using FIAP.AgroSolutions.Farm.Application.Abstractions;
using FIAP.AgroSolutions.Farm.Application.DTOs;
using FIAP.AgroSolutions.Farm.Application.Services;
using FIAP.AgroSolutions.Farm.Domain.Entities;
using FluentAssertions;
using Moq;

namespace FIAP.AgroSolutions.Farm.Tests.Unit.Services;

public class FarmServiceTests
{
    private readonly Mock<IFarmRepository> _farmRepo = new();
    private readonly Mock<IFieldRepository> _fieldRepo = new();

    private FarmService CreateSut() => new(_farmRepo.Object, _fieldRepo.Object);

    [Fact]
    public async Task CreateFarmAsync_NameBlank_ShouldThrow()
    {
        // Arrange
        var sut = CreateSut();

        // Act
        var act = async () =>
            await sut.CreateFarmAsync(Guid.NewGuid(),
                new CreateFarmRequest("   ", null, null, null),
                CancellationToken.None);

        // Assert
        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("*Name is required*");

        _farmRepo.VerifyNoOtherCalls();
        _fieldRepo.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task CreateFarmAsync_ShouldTrim_AndPersist()
    {
        // Arrange
        var sut = CreateSut();
        var owner = Guid.NewGuid();

        Domain.Entities.Farm? captured = null;

        _farmRepo.Setup(r => r.AddAsync(It.IsAny<Domain.Entities.Farm>(), It.IsAny<CancellationToken>()))
            .Callback<Domain.Entities.Farm, CancellationToken>((f, _) => captured = f)
            .Returns(Task.CompletedTask);

        var req = new CreateFarmRequest(" Fazenda X ", "  GO  ", -12.34m, -45.67m);

        // Act
        var res = await sut.CreateFarmAsync(owner, req, CancellationToken.None);

        // Assert
        captured.Should().NotBeNull();
        captured!.OwnerUserId.Should().Be(owner);
        captured.Name.Should().Be("Fazenda X");
        captured.LocationDescription.Should().Be("GO");
        captured.Latitude.Should().Be(-12.34m);
        captured.Longitude.Should().Be(-45.67m);

        res.Id.Should().Be(captured.Id);
        res.Name.Should().Be("Fazenda X");

        _farmRepo.Verify(r => r.AddAsync(It.IsAny<Domain.Entities.Farm>(), It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task CreateFieldAsync_CropBlank_ShouldThrow()
    {
        // Arrange
        var sut = CreateSut();

        // Act
        var act = async () =>
            await sut.CreateFieldAsync(Guid.NewGuid(), Guid.NewGuid(),
                new CreateFieldRequest("Talhão 1", "   ", null, null, null),
                CancellationToken.None);

        // Assert
        await act.Should().ThrowAsync<ArgumentException>()
            .WithMessage("*Crop is required*");
    }

    [Fact]
    public async Task CreateFieldAsync_FarmNotFound_ShouldThrowKeyNotFound()
    {
        // Arrange
        var sut = CreateSut();
        var owner = Guid.NewGuid();
        var farmId = Guid.NewGuid();

        _farmRepo.Setup(r => r.GetByIdAsync(farmId, owner, It.IsAny<CancellationToken>()))
            .ReturnsAsync((Domain.Entities.Farm?)null);

        // Act
        var act = async () =>
            await sut.CreateFieldAsync(owner, farmId,
                new CreateFieldRequest("Talhão 1", "Soja", null, null, null),
                CancellationToken.None);

        // Assert
        await act.Should().ThrowAsync<KeyNotFoundException>()
            .WithMessage("*Farm not found*");

        _fieldRepo.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task CreateFieldAsync_ShouldPersistField_WithTrim()
    {
        // Arrange
        var sut = CreateSut();
        var owner = Guid.NewGuid();
        var farmId = Guid.NewGuid();

        _farmRepo.Setup(r => r.GetByIdAsync(farmId, owner, It.IsAny<CancellationToken>()))
            .ReturnsAsync(new Domain.Entities.Farm { Id = farmId, OwnerUserId = owner, Name = "Farm" });

        Field? captured = null;

        _fieldRepo.Setup(r => r.AddAsync(It.IsAny<Field>(), It.IsAny<CancellationToken>()))
            .Callback<Field, CancellationToken>((f, _) => captured = f)
            .Returns(Task.CompletedTask);

        var req = new CreateFieldRequest(" Talhão A ", " Soja ", "desc", -10m, -20m);

        // Act
        var res = await sut.CreateFieldAsync(owner, farmId, req, CancellationToken.None);

        // Assert
        captured.Should().NotBeNull();
        captured!.OwnerUserId.Should().Be(owner);
        captured.FarmId.Should().Be(farmId);
        captured.Name.Should().Be("Talhão A");
        captured.Crop.Should().Be("Soja");
        captured.Latitude.Should().Be(-10m);
        captured.Longitude.Should().Be(-20m);

        res.Id.Should().Be(captured.Id);

        _fieldRepo.Verify(r => r.AddAsync(It.IsAny<Field>(), It.IsAny<CancellationToken>()), Times.Once);
    }
}