using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;
using FIAP.AgroSolutions.Alerts.Infrastructure.Repositories;
using FIAP.AgroSolutions.Alerts.Tests.TestCommon.Db;
using FluentAssertions;

namespace FIAP.AgroSolutions.Alerts.Tests.Integration.Infrastructure.Repositories;

public class AlertRepositoryTests
{
    [Fact]
    public async Task GetActiveByFieldAsync_ShouldReturnOnlyUnresolved()
    {
        await using var db = new SqliteInMemoryDb();
        await using var ctx = AlertsDbContextFactory.Create(db.Connection);

        var fieldId = Guid.NewGuid();

        ctx.Alerts.AddRange(
            new Alert
            {
                FieldId = fieldId,
                Type = AlertType.Drought,
                Severity = AlertSeverity.Warning,
                Message = "A",
                TriggeredAtUtc = DateTime.UtcNow.AddMinutes(-30),
                CreatedAtUtc = DateTime.UtcNow.AddMinutes(-30),
                ResolvedAtUtc = null
            },
            new Alert
            {
                FieldId = fieldId,
                Type = AlertType.HeavyRain,
                Severity = AlertSeverity.Critical,
                Message = "B",
                TriggeredAtUtc = DateTime.UtcNow.AddMinutes(-20),
                CreatedAtUtc = DateTime.UtcNow.AddMinutes(-20),
                ResolvedAtUtc = DateTime.UtcNow.AddMinutes(-10)
            }
        );

        await ctx.SaveChangesAsync();

        var repo = new AlertRepository(ctx);

        var active = await repo.GetActiveByFieldAsync(fieldId, CancellationToken.None);

        active.Should().HaveCount(1);
        active[0].ResolvedAtUtc.Should().BeNull();
    }

    [Fact]
    public async Task ResolveAllActiveAsync_ShouldSetResolvedAtUtc()
    {
        await using var db = new SqliteInMemoryDb();
        await using var ctx = AlertsDbContextFactory.Create(db.Connection);

        var fieldId = Guid.NewGuid();

        ctx.Alerts.AddRange(
            new Alert
            {
                FieldId = fieldId,
                Type = AlertType.Drought,
                Severity = AlertSeverity.Warning,
                Message = "A",
                TriggeredAtUtc = DateTime.UtcNow.AddMinutes(-30),
                CreatedAtUtc = DateTime.UtcNow.AddMinutes(-30),
                ResolvedAtUtc = null
            },
            new Alert
            {
                FieldId = fieldId,
                Type = AlertType.Waterlogging,
                Severity = AlertSeverity.Warning,
                Message = "B",
                TriggeredAtUtc = DateTime.UtcNow.AddMinutes(-25),
                CreatedAtUtc = DateTime.UtcNow.AddMinutes(-25),
                ResolvedAtUtc = null
            }
        );

        await ctx.SaveChangesAsync();

        var repo = new AlertRepository(ctx);

        var resolvedAt = DateTime.UtcNow;
        var updated = await repo.ResolveAllActiveAsync(fieldId, resolvedAt, CancellationToken.None);

        updated.Should().Be(2);

        var activeAfter = await repo.GetActiveByFieldAsync(fieldId, CancellationToken.None);
        activeAfter.Should().BeEmpty();
    }
}