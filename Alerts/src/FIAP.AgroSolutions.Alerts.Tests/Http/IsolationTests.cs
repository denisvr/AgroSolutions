using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence;
using FIAP.AgroSolutions.Testing;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Json;

namespace FIAP.AgroSolutions.Alerts.Tests.Http;

/// <summary>A user reaches only the data of their own fields.</summary>
public class IsolationTests(ApiFactory<Program, AlertsDbContext> api)
    : IClassFixture<ApiFactory<Program, AlertsDbContext>>, IAsyncLifetime
{
    private static readonly Endpoint[] FieldEndpoints =
    [
        new("GET /api/alerts", "?fieldId={fieldId}"),
        new("POST /api/alerts/{alertId:guid}/resolve"),
        new("POST /api/alerts/resolve/by-type", "?fieldId={fieldId}&type=Drought"),
        new("POST /api/alerts/resolve/all", "?fieldId={fieldId}"),
        new("GET /api/readings", "?fieldId={fieldId}"),
        new("GET /api/rule-engine/state", "?fieldId={fieldId}"),
        new("GET /api/fields/{fieldId:guid}/status"),
        new("GET /api/fields/{fieldId:guid}/sensor/summary"),
        new("GET /api/fields/{fieldId:guid}/sensor/readings"),
        new("GET /api/fields/{fieldId:guid}/sensor/series", "?fromUtc=2026-01-01&toUtc=2026-01-02"),
    ];

    /// <summary>The rules are the same for everyone.</summary>
    private static readonly Endpoint[] CommonEndpoints =
    [
        new("GET /api/rule-engine/rules"),
        new("GET /api/rule-engine/metadata"),
    ];

    private readonly Guid _ownerId = Guid.NewGuid();
    private readonly Guid _fieldId = Guid.NewGuid();
    private readonly Guid _alertId = Guid.NewGuid();

    public static TheoryData<string> FieldEndpointNames => new(FieldEndpoints.Select(e => e.Name));

    [Fact]
    public void Every_endpoint_is_in_these_tests()
    {
        Endpoint.DeclaredBy(api.Services).Should()
            .BeEquivalentTo(FieldEndpoints.Concat(CommonEndpoints).Select(e => e.Name));
    }

    [Theory]
    [MemberData(nameof(FieldEndpointNames))]
    public async Task Only_the_owner_reaches_the_field(string name)
    {
        var endpoint = FieldEndpoints.Single(e => e.Name == name);

        (await Call(endpoint, api.CreateClient())).Should().Be(HttpStatusCode.Unauthorized, $"{endpoint} needs sign-in");
        (await Call(endpoint, api.CreateClientFor(Guid.NewGuid()))).Should().Be(HttpStatusCode.NotFound, $"{endpoint} is private");
        (await ActiveAlerts()).Should().Be(1, "another user cannot resolve the alert");
        (await Call(endpoint, api.CreateClientFor(_ownerId))).Should().Be(HttpStatusCode.OK, $"{endpoint} works for the owner");
    }

    [Fact]
    public async Task Common_endpoints_require_sign_in()
    {
        foreach (var endpoint in CommonEndpoints)
        {
            (await Call(endpoint, api.CreateClient())).Should().Be(HttpStatusCode.Unauthorized);
            (await Call(endpoint, api.CreateClientFor(Guid.NewGuid()))).Should().Be(HttpStatusCode.OK);
        }
    }

    [Fact]
    public async Task A_deleted_field_is_no_longer_reached()
    {
        await api.AnnounceFieldAsync(_fieldId, _ownerId, deleted: true);

        foreach (var endpoint in FieldEndpoints)
        {
            (await Call(endpoint, api.CreateClientFor(_ownerId))).Should().Be(HttpStatusCode.NotFound, $"{endpoint}");
        }
    }

    private async Task<HttpStatusCode> Call(Endpoint endpoint, HttpClient client) =>
        (await endpoint.CallAsync(client, ("fieldId", _fieldId), ("alertId", _alertId))).StatusCode;

    private async Task<int> ActiveAlerts()
    {
        var alerts = await api.CreateClientFor(_ownerId)
            .GetFromJsonAsync<List<AlertResponse>>($"/api/alerts?fieldId={_fieldId}");
        return alerts!.Count(a => a.ResolvedAtUtc is null);
    }

    public async Task InitializeAsync()
    {
        await api.AnnounceFieldAsync(_fieldId, _ownerId);

        using var scope = api.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AlertsDbContext>();
        db.Alerts.Add(new Alert { Id = _alertId, FieldId = _fieldId, Type = AlertType.Drought, Message = "Dry" });
        await db.SaveChangesAsync();
    }

    public Task DisposeAsync() => Task.CompletedTask;
}
