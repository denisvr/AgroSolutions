using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;
using FluentAssertions;
using Moq;

namespace FIAP.AgroSolutions.Alerts.Tests.Unit.Application.Services;

public class AlertEngineServiceTests
{
    private readonly Mock<IFieldStateRepository> _states = new();
    private readonly Mock<IAlertRepository> _alerts = new();
    private readonly Mock<IAlertRuleRepository> _rules = new();
    private readonly Mock<IReadingsQuery> _readings = new();
    private readonly Mock<IUnitOfWork> _uow = new();

    private AlertEngineService CreateSut()
        => new(_states.Object, _alerts.Object, _rules.Object, _readings.Object, _uow.Object);

    private static SensorReadingReceivedEvent Evt(
        Guid fieldId,
        decimal soil,
        decimal temp,
        decimal rain,
        DateTime measuredUtc,
        DateTime receivedUtc,
        string eventType = "SensorReadingReceived",
        Guid? readingId = null)
    {
        return new SensorReadingReceivedEvent
        {
            EventType = eventType,
            ReadingId = readingId ?? Guid.NewGuid(),
            FieldId = fieldId,
            SoilMoisturePercent = soil,
            TemperatureC = temp,
            RainMm = rain,
            MeasuredAtUtc = measuredUtc,
            ReceivedAtUtc = receivedUtc
        };
    }

    [Fact]
    public async Task ProcessAsync_ReadingDeliveredTwice_ShouldChangeNothing()
    {
        var evt = Evt(Guid.NewGuid(), soil: 10m, temp: 40m, rain: 60m, DateTime.UtcNow, DateTime.UtcNow);
        _readings.Setup(r => r.ExistsAsync(evt.ReadingId, It.IsAny<CancellationToken>())).ReturnsAsync(true);

        await CreateSut().ProcessAsync(evt, CancellationToken.None);

        _states.VerifyNoOtherCalls();
        _alerts.VerifyNoOtherCalls();
        _uow.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task ProcessAsync_ShouldPersistReading_UpsertState_AndCommit()
    {
        // Arrange
        var sut = CreateSut();

        var fieldId = Guid.NewGuid();
        var now = DateTime.UtcNow;

        var evt = Evt(
            fieldId: fieldId,
            soil: 55m,
            temp: 26m,
            rain: 1.2m,
            measuredUtc: now.AddMinutes(-1),
            receivedUtc: now,
            readingId: Guid.NewGuid());

        _states.Setup(s => s.GetAsync(fieldId, It.IsAny<CancellationToken>()))
            .ReturnsAsync((FieldState?)null);

        _rules.Setup(r => r.GetEnabledAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<AlertRule>()); // sem regras, valida fluxo base

        // Act
        await sut.ProcessAsync(evt, CancellationToken.None);

        // Assert
        _readings.Verify(r => r.AddAsync(It.Is<SensorReading>(x =>
            x.Id == evt.ReadingId &&
            x.FieldId == evt.FieldId &&
            x.SoilMoisturePercent == evt.SoilMoisturePercent &&
            x.TemperatureC == evt.TemperatureC &&
            x.RainMm == evt.RainMm &&
            x.MeasuredAtUtc == evt.MeasuredAtUtc &&
            x.ReceivedAtUtc == evt.ReceivedAtUtc
        ), It.IsAny<CancellationToken>()), Times.Once);

        _states.Verify(s => s.UpsertAsync(It.Is<FieldState>(st =>
            st.FieldId == fieldId &&
            st.LastSoilMoisturePercent == evt.SoilMoisturePercent &&
            st.LastTemperatureC == evt.TemperatureC &&
            st.LastRainMm == evt.RainMm &&
            st.UpdatedAtUtc != default
        ), It.IsAny<CancellationToken>()), Times.Once);

        _uow.Verify(u => u.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task ThresholdDuration_WhenConditionHoldsLongEnough_ShouldCreateAlertOnce()
    {
        // Arrange
        var sut = CreateSut();
        var fieldId = Guid.NewGuid();

        var state = new FieldState
        {
            FieldId = fieldId,
            Rules = new List<RuleState>()
        };

        _states.Setup(s => s.GetAsync(fieldId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(state);

        var rule = new AlertRule
        {
            RuleKey = "DroughtV1",
            Name = "Drought",
            IsEnabled = true,
            Type = AlertType.Drought,
            Severity = AlertSeverity.Warning,

            Kind = RuleKind.ThresholdDuration,
            Metric = SensorMetric.SoilMoisturePercent,
            Operator = ComparisonOp.LessThan,
            ThresholdValue = 30m,
            DurationMinutes = 2,

            MessageTemplate = "Soil < {threshold} at {measuredAt}"
        };

        _rules.Setup(r => r.GetEnabledAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<AlertRule> { rule });

        var created = new List<Alert>();
        _alerts.Setup(a => a.AddAsync(It.IsAny<Alert>(), It.IsAny<CancellationToken>()))
            .Callback<Alert, CancellationToken>((a, _) => created.Add(a))
            .Returns(Task.CompletedTask);

        var t0 = DateTime.UtcNow.AddMinutes(-3);
        var evt1 = Evt(fieldId, soil: 20m, temp: 25m, rain: 0m, measuredUtc: t0, receivedUtc: t0);

        // após >= 2 min em condição => deve disparar
        var t1 = t0.AddMinutes(2);
        var evt2 = Evt(fieldId, soil: 20m, temp: 25m, rain: 0m, measuredUtc: t1, receivedUtc: t1);

        // Act
        await sut.ProcessAsync(evt1, CancellationToken.None);
        await sut.ProcessAsync(evt2, CancellationToken.None);

        // Assert
        created.Should().HaveCount(1);
        created[0].FieldId.Should().Be(fieldId);
        created[0].Type.Should().Be(AlertType.Drought);

        // Não deve spammar se processar de novo com condição ainda verdadeira
        await sut.ProcessAsync(evt2, CancellationToken.None);
        created.Should().HaveCount(1);
    }

    [Fact]
    public async Task InstantCooldown_WhenTriggeredTwiceInsideCooldown_ShouldCreateOnlyOnce()
    {
        // Arrange
        var sut = CreateSut();
        var fieldId = Guid.NewGuid();

        var state = new FieldState
        {
            FieldId = fieldId,
            Rules = new List<RuleState>()
        };

        _states.Setup(s => s.GetAsync(fieldId, It.IsAny<CancellationToken>()))
            .ReturnsAsync(state);

        var rule = new AlertRule
        {
            RuleKey = "HeatV1",
            Name = "Heat Stress",
            IsEnabled = true,
            Type = AlertType.HeatStress,
            Severity = AlertSeverity.Warning,

            Kind = RuleKind.ThresholdInstantCooldown,
            Metric = SensorMetric.TemperatureC,
            Operator = ComparisonOp.GreaterThan,
            ThresholdValue = 35m,
            CooldownMinutes = 10,

            MessageTemplate = "Temp > {threshold}"
        };

        _rules.Setup(r => r.GetEnabledAsync(It.IsAny<CancellationToken>()))
            .ReturnsAsync(new List<AlertRule> { rule });

        var created = new List<Alert>();
        _alerts.Setup(a => a.AddAsync(It.IsAny<Alert>(), It.IsAny<CancellationToken>()))
            .Callback<Alert, CancellationToken>((a, _) => created.Add(a))
            .Returns(Task.CompletedTask);

        var t0 = DateTime.UtcNow.AddMinutes(-20);
        var evt1 = Evt(fieldId, soil: 50m, temp: 40m, rain: 0m, measuredUtc: t0, receivedUtc: t0);

        // dentro do cooldown (t0 + 5min)
        var t1 = t0.AddMinutes(5);
        var evt2 = Evt(fieldId, soil: 50m, temp: 40m, rain: 0m, measuredUtc: t1, receivedUtc: t1);

        // Act
        await sut.ProcessAsync(evt1, CancellationToken.None);
        await sut.ProcessAsync(evt2, CancellationToken.None);

        // Assert
        created.Should().HaveCount(1);
        created[0].Type.Should().Be(AlertType.HeatStress);
    }
}