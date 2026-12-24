using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.Testing;
using FluentAssertions;
using System.Net;
using System.Net.Http.Json;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Http;

/// <summary>A user reads and sends data only for their own fields.</summary>
public class IsolationTests(ApiFactory<Program, IngestionDbContext> api)
    : IClassFixture<ApiFactory<Program, IngestionDbContext>>
{
    private readonly Guid _ownerId = Guid.NewGuid();
    private readonly Guid _fieldId = Guid.NewGuid();

    private Endpoint[] Endpoints =>
    [
        new("POST /api/readings", Body: new CreateReadingRequest(_fieldId, 55m, 26.5m, 1.2m, DateTime.UtcNow)),
        new("GET /api/readings", "?fieldId={fieldId}"),
        new("POST /api/simulate/burst", "?fieldId={fieldId}&count=1"),
        new("POST /api/simulate/weather-history", "?fieldId={fieldId}&latitude=0&longitude=0"),
        new("GET /api/fields/{fieldId:guid}/sensor-key"),
        new("POST /api/fields/{fieldId:guid}/sensor-key"),
        new("DELETE /api/fields/{fieldId:guid}/sensor-key"),
    ];

    [Fact]
    public void Every_endpoint_is_in_these_tests()
    {
        Endpoint.DeclaredBy(api.Services).Should().BeEquivalentTo(Endpoints.Select(e => e.Name));
    }

    [Fact]
    public async Task Every_endpoint_requires_sign_in()
    {
        await AllShouldReturn(HttpStatusCode.Unauthorized, api.CreateClient());
    }

    [Fact]
    public async Task Another_user_does_not_reach_the_field()
    {
        await api.AnnounceFieldAsync(_fieldId, _ownerId);

        await AllShouldReturn(HttpStatusCode.NotFound, api.CreateClientFor(Guid.NewGuid()));

        var stored = await api.CreateClientFor(_ownerId)
            .GetFromJsonAsync<List<ReadingResponse>>($"/api/readings?fieldId={_fieldId}");
        stored.Should().BeEmpty();
    }

    [Fact]
    public async Task The_owner_reaches_the_field()
    {
        await api.AnnounceFieldAsync(_fieldId, _ownerId);

        // The weather history is left out because it calls Open-Meteo.
        foreach (var endpoint in Endpoints.Where(e => !e.Name.EndsWith("weather-history")))
        {
            (await Call(endpoint, api.CreateClientFor(_ownerId))).IsSuccessStatusCode.Should().BeTrue($"{endpoint}");
        }
    }

    [Fact]
    public async Task A_field_that_does_not_exist_is_refused()
    {
        await AllShouldReturn(HttpStatusCode.NotFound, api.CreateClientFor(_ownerId));
    }

    [Fact]
    public async Task A_deleted_field_is_refused()
    {
        await api.AnnounceFieldAsync(_fieldId, _ownerId);
        await api.AnnounceFieldAsync(_fieldId, _ownerId, deleted: true);

        await AllShouldReturn(HttpStatusCode.NotFound, api.CreateClientFor(_ownerId));
    }

    private async Task AllShouldReturn(HttpStatusCode expected, HttpClient client)
    {
        foreach (var endpoint in Endpoints)
        {
            (await Call(endpoint, client)).StatusCode.Should().Be(expected, $"{endpoint}");
        }
    }

    private Task<HttpResponseMessage> Call(Endpoint endpoint, HttpClient client) =>
        endpoint.CallAsync(client, ("fieldId", _fieldId));
}
