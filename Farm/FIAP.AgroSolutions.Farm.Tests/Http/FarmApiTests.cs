using FIAP.AgroSolutions.Farm.Application.Abstractions;
using FIAP.AgroSolutions.Farm.Application.DTOs;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using FIAP.AgroSolutions.Testing;
using FluentAssertions;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using System.Net;
using System.Net.Http.Json;

namespace FIAP.AgroSolutions.Farm.Tests.Http;

public class FarmApiTests(ApiFactory<Program, FarmDbContext> api) : IClassFixture<ApiFactory<Program, FarmDbContext>>
{
    private readonly HttpClient _owner = api.CreateClientFor(Guid.NewGuid());
    private readonly HttpClient _stranger = api.CreateClientFor(Guid.NewGuid());

    [Theory]
    [InlineData("/health/live")]
    [InlineData("/health/ready")]
    [InlineData("/health")]
    [InlineData("/metrics")]
    public async Task Operational_endpoints_do_not_require_sign_in(string path)
    {
        var response = await api.CreateClient().GetAsync(path);

        response.StatusCode.Should().NotBe(HttpStatusCode.Unauthorized).And.NotBe(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Business_endpoints_require_sign_in()
    {
        var response = await api.CreateClient().GetAsync("/api/farms");

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Creates_reads_updates_and_deletes_a_field()
    {
        var field = await CreateField();

        var updated = await _owner.PutAsJsonAsync($"/api/fields/{field.Id}", ValidField with { Name = "North" });
        updated.StatusCode.Should().Be(HttpStatusCode.OK);

        var read = await _owner.GetFromJsonAsync<FieldResponse>($"/api/fields/{field.Id}");
        read!.Name.Should().Be("North");

        (await _owner.DeleteAsync($"/api/fields/{field.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await _owner.GetAsync($"/api/fields/{field.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    public static TheoryData<CreateFarmRequest, string> InvalidFarms => new()
    {
        { ValidFarm with { Name = "" }, "Name" },
        { ValidFarm with { Name = "   " }, "Name" },
        { ValidFarm with { Name = new string('x', 121) }, "Name" },
        { ValidFarm with { LocationDescription = new string('x', 251) }, "LocationDescription" },
        { ValidFarm with { Latitude = 90.4m }, "Latitude" },
        { ValidFarm with { Longitude = -180.4m }, "Longitude" },
    };

    [Theory]
    [MemberData(nameof(InvalidFarms))]
    public async Task Rejects_an_invalid_farm_and_names_the_property(CreateFarmRequest request, string property)
    {
        var response = await _owner.PostAsJsonAsync("/api/farms", request);

        await ShouldBeInvalid(response, property);
    }

    public static TheoryData<CreateFieldRequest, string> InvalidFields => new()
    {
        { ValidField with { Name = " " }, "Name" },
        { ValidField with { Name = new string('x', 121) }, "Name" },
        { ValidField with { Crop = "" }, "Crop" },
        { ValidField with { Crop = new string('x', 81) }, "Crop" },
        { ValidField with { BoundaryDescription = new string('x', 501) }, "BoundaryDescription" },
        { ValidField with { Latitude = -91m }, "Latitude" },
        { ValidField with { Longitude = 181m }, "Longitude" },
    };

    [Theory]
    [MemberData(nameof(InvalidFields))]
    public async Task Rejects_an_invalid_field_and_names_the_property(CreateFieldRequest request, string property)
    {
        var field = await CreateField();

        await ShouldBeInvalid(await _owner.PostAsJsonAsync($"/api/farms/{field.FarmId}/fields", request), property);
        await ShouldBeInvalid(await _owner.PutAsJsonAsync($"/api/fields/{field.Id}", request), property);
    }

    [Fact]
    public async Task Hides_the_farms_and_fields_of_another_user()
    {
        var field = await CreateField();

        HttpResponseMessage[] responses =
        [
            await _stranger.GetAsync($"/api/farms/{field.FarmId}"),
            await _stranger.PutAsJsonAsync($"/api/farms/{field.FarmId}", ValidFarm),
            await _stranger.PostAsJsonAsync($"/api/farms/{field.FarmId}/fields", ValidField),
            await _stranger.DeleteAsync($"/api/farms/{field.FarmId}"),
            await _stranger.GetAsync($"/api/fields/{field.Id}"),
            await _stranger.PutAsJsonAsync($"/api/fields/{field.Id}", ValidField),
            await _stranger.DeleteAsync($"/api/fields/{field.Id}"),
        ];

        responses.Should().OnlyContain(r => r.StatusCode == HttpStatusCode.NotFound);
        (await _owner.GetAsync($"/api/fields/{field.Id}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task An_unexpected_failure_hides_the_details_and_can_be_read_by_the_front_end()
    {
        var service = new Mock<IFarmService>();
        service.Setup(s => s.GetFarmsAsync(It.IsAny<Guid>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("secret detail"));
        using var broken = api.WithWebHostBuilder(b => b.ConfigureTestServices(s => s.AddScoped(_ => service.Object)));

        var request = new HttpRequestMessage(HttpMethod.Get, "/api/farms");
        request.Headers.Add(TestAuthHandler.UserHeader, Guid.NewGuid().ToString());
        request.Headers.Add("Origin", "http://localhost:4200");
        var response = await broken.CreateClient().SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.InternalServerError);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        (await response.Content.ReadAsStringAsync()).Should().NotContain("secret detail");
        response.Headers.GetValues("Access-Control-Allow-Origin").Should().Equal("http://localhost:4200");
    }

    private static CreateFarmRequest ValidFarm => new("Farm", "Petrolina", -9.39m, -40.5m);
    private static CreateFieldRequest ValidField => new("Field", "Soy", null, -9.39m, -40.5m);

    private async Task<FieldResponse> CreateField()
    {
        var farm = await (await _owner.PostAsJsonAsync("/api/farms", ValidFarm)).Content.ReadFromJsonAsync<FarmResponse>();
        var response = await _owner.PostAsJsonAsync($"/api/farms/{farm!.Id}/fields", ValidField);
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await response.Content.ReadFromJsonAsync<FieldResponse>())!;
    }

    private static async Task ShouldBeInvalid(HttpResponseMessage response, string property)
    {
        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        response.Content.Headers.ContentType!.MediaType.Should().Be("application/problem+json");
        (await response.Content.ReadAsStringAsync()).Should().Contain($"\"{property}\"");
    }
}
