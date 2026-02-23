using FIAP.AgroSolutions.Farm.Domain.Entities;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using FIAP.AgroSolutions.Farm.Tests.TestCommon.Db;
using FluentAssertions;

namespace FIAP.AgroSolutions.Farm.Tests.Integration.Infrastructure.Repositories;

public class FieldRepositoryTests
{
    [Fact]
    public async Task GetAllAsync_WhenFarmIdProvided_ShouldFilter()
    {
        // Arrange
        await using var db = new SqliteInMemoryDb();
        using var ctx = FarmDbContextFactory.Create(db.Connection);

        var owner = Guid.NewGuid();
        var farm1 = new Domain.Entities.Farm { OwnerUserId = owner, Name = "Farm1" };
        var farm2 = new Domain.Entities.Farm { OwnerUserId = owner, Name = "Farm2" };

        ctx.Farms.AddRange(farm1, farm2);

        ctx.Fields.AddRange(
            new Field { OwnerUserId = owner, FarmId = farm1.Id, Name = "A", Crop = "Soja" },
            new Field { OwnerUserId = owner, FarmId = farm1.Id, Name = "B", Crop = "Soja" },
            new Field { OwnerUserId = owner, FarmId = farm2.Id, Name = "C", Crop = "Milho" }
        );

        await ctx.SaveChangesAsync();

        var repo = new FieldRepository(ctx);

        // Act
        var res = await repo.GetAllAsync(owner, farm1.Id, CancellationToken.None);

        // Assert
        res.Should().HaveCount(2);
        res.All(x => x.FarmId == farm1.Id).Should().BeTrue();
    }
}