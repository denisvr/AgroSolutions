using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FluentAssertions;
using Moq;

namespace FIAP.AgroSolutions.Alerts.Tests.Unit.Application.Services;

public class SensorsQueryServiceTests
{
    [Theory]
    [InlineData(1, "2026-01-02T03:47:00Z")]
    [InlineData(7, "2026-01-02T03:46:00Z")]
    [InlineData(15, "2026-01-02T03:45:00Z")]
    [InlineData(60, "2026-01-02T03:00:00Z")]
    [InlineData(90, "2026-01-02T03:00:00Z")]
    [InlineData(120, "2026-01-02T02:00:00Z")]
    [InlineData(180, "2026-01-02T03:00:00Z")]
    [InlineData(240, "2026-01-02T00:00:00Z")]
    public Task Buckets_are_counted_from_the_unix_epoch(int bucketMinutes, string expected) =>
        ShouldStartAt(new DateTime(2026, 1, 2, 3, 47, 31, DateTimeKind.Utc), bucketMinutes, expected);

    [Theory]
    [InlineData(15, "1969-12-31T23:45:00Z")]
    [InlineData(240, "1969-12-31T20:00:00Z")]
    public Task Buckets_before_1970_start_before_the_reading_too(int bucketMinutes, string expected) =>
        ShouldStartAt(new DateTime(1969, 12, 31, 23, 47, 31, DateTimeKind.Utc), bucketMinutes, expected);

    private static async Task ShouldStartAt(DateTime measuredAt, int bucketMinutes, string expected)
    {
        var readings = new Mock<ISensorReadingsQuery>();
        readings.Setup(r => r.GetRangeAsync(It.IsAny<Guid>(), It.IsAny<DateTime>(), It.IsAny<DateTime>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync([new SensorReading { MeasuredAtUtc = measuredAt }]);
        var service = new SensorsQueryService(readings.Object, Mock.Of<IFieldStateRepository>());

        var series = await service.GetSeriesAsync(
            Guid.NewGuid(), measuredAt.AddDays(-1), measuredAt.AddDays(1), bucketMinutes, default);

        var start = series.Points.Should().ContainSingle().Subject.BucketStartUtc;
        start.Should().Be(DateTime.Parse(expected).ToUniversalTime());
        start.Kind.Should().Be(DateTimeKind.Utc);
    }
}
