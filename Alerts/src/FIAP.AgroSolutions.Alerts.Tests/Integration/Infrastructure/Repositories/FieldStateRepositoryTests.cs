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

    [Fact]
    public async Task UpsertAsync_saves_what_changed_in_a_state_already_loaded()
    {
        await using var db = new SqliteInMemoryDb();
        var fieldId = Guid.NewGuid();
        await using (var first = AlertsDbContextFactory.Create(db.Connection))
        {
            await new FieldStateRepository(first).UpsertAsync(new FieldState { FieldId = fieldId }, default);
            await first.SaveChangesAsync(default);
        }

        await using (var second = AlertsDbContextFactory.Create(db.Connection))
        {
            var repo = new FieldStateRepository(second);
            var state = (await repo.GetAsync(fieldId, default))!;
            state.LastRainMm = 7;
            state.Rules.Add(new RuleState { FieldId = fieldId, RuleKey = "DroughtV1" });
            await repo.UpsertAsync(state, default);
            await second.SaveChangesAsync(default);
        }

        await using var ctx = AlertsDbContextFactory.Create(db.Connection);
        var saved = (await new FieldStateRepository(ctx).GetAsync(fieldId, default))!;
        saved.LastRainMm.Should().Be(7);
        saved.Rules.Should().ContainSingle().Which.RuleKey.Should().Be("DroughtV1");
    }
}