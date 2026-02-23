using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Infrastructure.Repositories;
using FIAP.AgroSolutions.Alerts.Tests.TestCommon.Db;
using FluentAssertions;

namespace FIAP.AgroSolutions.Alerts.Tests.Integration.Infrastructure.Repositories;

public class FieldStateRepositoryTests
{
    [Fact]
    public async Task UpsertAsync_WhenNew_ShouldInsertStateAndRules()
    {
        // Arrange
        await using var db = new SqliteInMemoryDb();
        await using var ctx = AlertsDbContextFactory.Create(db.Connection);

        var repo = new FieldStateRepository(ctx);

        var fieldId = Guid.NewGuid();
        var now = DateTime.UtcNow;

        var state = new FieldState
        {
            FieldId = fieldId,
            UpdatedAtUtc = now,
            LastRainMm = 10,
            Rules = new List<RuleState>
            {
                new() { FieldId = fieldId, RuleKey = "DroughtV1", AlertActive = false, UpdatedAtUtc = now },
                new() { FieldId = fieldId, RuleKey = "HeavyRainV1", AlertActive = true, UpdatedAtUtc = now }
            }
        };

        // Act
        await repo.UpsertAsync(state, CancellationToken.None);
        await ctx.SaveChangesAsync(CancellationToken.None);

        // Assert
        var loaded = await repo.GetAsync(fieldId, CancellationToken.None);
        loaded.Should().NotBeNull();
        loaded!.FieldId.Should().Be(fieldId);
        loaded.Rules.Should().HaveCount(2);
        loaded.Rules.Select(r => r.RuleKey).Should().Contain(new[] { "DroughtV1", "HeavyRainV1" });
    }
}