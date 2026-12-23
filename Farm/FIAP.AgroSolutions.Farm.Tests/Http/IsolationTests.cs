using FIAP.AgroSolutions.Farm.Application.DTOs;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using FIAP.AgroSolutions.Testing;
using FluentAssertions;
using System.Net;
using System.Net.Http.Json;

namespace FIAP.AgroSolutions.Farm.Tests.Http;

/// <summary>A user reaches only their own farms and fields.</summary>
public class IsolationTests(ApiFactory<Program, FarmDbContext> api) : IClassFixture<ApiFactory<Program, FarmDbContext>>
{
    private static readonly CreateFarmRequest ValidFarm = new("Farm", "Petrolina", -9.39m, -40.5m);
    private static readonly CreateFieldRequest ValidField = new("Field", "Soy", null, -9.39m, -40.5m);

    private static readonly Endpoint[] ItemEndpoints =
    [
        new("GET /api/farms/{farmId:guid}"),
        new("PUT /api/farms/{farmId:guid}", Body: ValidFarm),
        new("POST /api/farms/{farmId:guid}/fields", Body: ValidField),
        new("DELETE /api/farms/{farmId:guid}"),
        new("GET /api/fields/{fieldId:guid}"),
        new("PUT /api/fields/{fieldId:guid}", Body: ValidField),
        new("DELETE /api/fields/{fieldId:guid}"),
        new("GET /api/weather/field/{fieldId:guid}"),
    ];

    private static readonly Endpoint[] ListEndpoints =
    [
        new("GET /api/farms"),
        new("GET /api/farms/all-with-fields"),
        new("GET /api/fields"),
    ];

    private static readonly Endpoint CreateFarm = new("POST /api/farms", Body: ValidFarm);

    private readonly HttpClient _owner = api.CreateClientFor(Guid.NewGuid());
    private readonly HttpClient _stranger = api.CreateClientFor(Guid.NewGuid());

    [Fact]
    public void Every_endpoint_is_in_these_tests()
    {
        Endpoint.DeclaredBy(api.Services).Should()
            .BeEquivalentTo(ItemEndpoints.Concat(ListEndpoints).Append(CreateFarm).Select(e => e.Name));
    }

    [Fact]
    public async Task Every_endpoint_requires_sign_in()
    {
        foreach (var endpoint in ItemEndpoints.Concat(ListEndpoints).Append(CreateFarm))
        {
            var response = await endpoint.CallAsync(api.CreateClient(), ("farmId", Guid.NewGuid()), ("fieldId", Guid.NewGuid()));
            response.StatusCode.Should().Be(HttpStatusCode.Unauthorized, $"{endpoint}");
        }
    }

    [Fact]
    public async Task Another_user_does_not_reach_a_farm_or_its_fields()
    {
        var farm = await (await CreateFarm.CallAsync(_owner)).Content.ReadFromJsonAsync<FarmResponse>();
        var created = await _owner.PostAsJsonAsync($"/api/farms/{farm!.Id}/fields", ValidField);
        var field = await created.Content.ReadFromJsonAsync<FieldResponse>();

        foreach (var endpoint in ItemEndpoints)
        {
            var response = await endpoint.CallAsync(_stranger, ("farmId", farm.Id), ("fieldId", field!.Id));
            response.StatusCode.Should().Be(HttpStatusCode.NotFound, $"{endpoint}");
        }

        foreach (var endpoint in ListEndpoints)
        {
            (await (await endpoint.CallAsync(_stranger)).Content.ReadAsStringAsync()).Should().Be("[]", $"{endpoint}");
            (await (await endpoint.CallAsync(_owner)).Content.ReadAsStringAsync()).Should().Contain(farm.Id.ToString(), $"{endpoint}");
        }
    }

    [Fact]
    public async Task A_token_that_does_not_identify_the_user_is_refused()
    {
        var client = api.CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.UserHeader, "not-a-guid");

        (await client.GetAsync("/api/farms")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }
}
