using FluentAssertions;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.Alerts.Tests.Scenarios;

public class ChaoticDeliveryTests
{
    [Fact]
    public async Task A_day_delivered_shuffled_and_twice_counts_each_reading_once()
    {
        await using var field = await AlertScenario.CreateAsync();
        var readings = Enumerable.Range(0, 24).Select(hour => (Id: Guid.NewGuid(), Hour: hour)).ToList();
        var messages = readings.Concat(readings).ToArray();
        new Random(1).Shuffle(messages);

        foreach (var (id, hour) in messages)
        {
            await field.Read(hour, soil: 20m, temp: 36m, rain: 25m, readingId: id);
        }

        await using var ctx = field.Context();
        var rain = (await ctx.SensorReadings.ToListAsync()).Sum(r => r.RainMm);
        rain.Should().Be(600m);
        (await field.AllAlerts()).Select(a => a.RuleKey).Should().NotBeEmpty().And.OnlyHaveUniqueItems();
    }
}
