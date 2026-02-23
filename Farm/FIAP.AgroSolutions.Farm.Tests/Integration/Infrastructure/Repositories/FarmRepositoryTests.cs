using FIAP.AgroSolutions.Farm.Domain.Entities;
using FIAP.AgroSolutions.Farm.Infrastructure.Repositories;
using FIAP.AgroSolutions.Farm.Tests.TestCommon.Db;
using FluentAssertions;

namespace FIAP.AgroSolutions.Farm.Tests.Integration.Infrastructure.Repositories;

public class FarmRepositoryTests
{
    [Fact]
    public async Task GetAllAsync_ShouldFilterByOwner()
    {
        // Arrange
        await using var db = new SqliteInMemoryDb();
        using var ctx = FarmDbContextFactory.Create(db.Connection);

        var owner1 = Guid.NewGuid();
        var owner2 = Guid.NewGuid();

        ctx.Farms.AddRange(
            new Domain.Entities.Farm { OwnerUserId = owner1, Name = "A" },
            new Domain.Entities.Farm { OwnerUserId = owner1, Name = "B" },
            new Domain.Entities.Farm { OwnerUserId = owner2, Name = "C" }
        );

        await ctx.SaveChangesAsync();

        var repo = new FarmRepository(ctx);

        // Act
        var res = await repo.GetAllAsync(owner1, CancellationToken.None);

        // Assert
        res.Should().HaveCount(2);
        res.All(x => x.OwnerUserId == owner1).Should().BeTrue();
    }

    [Fact]
    public async Task GetAllWithFieldsAsync_ShouldIncludeFields_AndFilterByOwner()
    {
        // Arrange
        await using var db = new SqliteInMemoryDb();
        using var ctx = FarmDbContextFactory.Create(db.Connection);

        var owner1 = Guid.NewGuid();
        var owner2 = Guid.NewGuid();

        var farm1 = new Domain.Entities.Farm { OwnerUserId = owner1, Name = "Farm 1" };
        var farm2 = new Domain.Entities.Farm { OwnerUserId = owner2, Name = "Farm 2" };

        ctx.Farms.AddRange(farm1, farm2);

        ctx.Fields.AddRange(
            new Field { OwnerUserId = owner1, FarmId = farm1.Id, Name = "F1", Crop = "Soja" },
            new Field { OwnerUserId = owner1, FarmId = farm1.Id, Name = "F2", Crop = "Milho" },
            new Field { OwnerUserId = owner2, FarmId = farm2.Id, Name = "X", Crop = "Cana" }
        );

        await ctx.SaveChangesAsync();

        var repo = new FarmRepository(ctx);

        // Act
        var res = await repo.GetAllWithFieldsAsync(owner1, CancellationToken.None);

        // Assert
        res.Should().HaveCount(1);
        res[0].Id.Should().Be(farm1.Id);
        res[0].Fields.Should().HaveCount(2);
    }
}