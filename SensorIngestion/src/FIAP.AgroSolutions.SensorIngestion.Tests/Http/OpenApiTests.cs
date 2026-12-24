using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.Testing;
using System.Net.Http.Json;
using System.Text.Json;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Http;

public class OpenApiTests(ApiFactory<Program, IngestionDbContext> api) : IClassFixture<ApiFactory<Program, IngestionDbContext>>
{
    [Fact]
    public Task The_committed_openapi_document_is_up_to_date() =>
        OpenApiSnapshot.ShouldMatchAsync(api.CreateClient(), "sensor-ingestion");

    [Theory]
    [InlineData("/api/simulate/burst", "202", "409")] // 409: onlyIfEmpty on a field with readings
    [InlineData("/api/simulate/weather-history", "202")]
    public async Task A_simulation_is_documented_as_accepted(string path, params string[] expected)
    {
        var document = await api.CreateClient().GetFromJsonAsync<JsonElement>("/swagger/v1/swagger.json");

        var responses = document.GetProperty("paths").GetProperty(path).GetProperty("post").GetProperty("responses");

        Assert.Equal(expected, responses.EnumerateObject().Select(r => r.Name));
    }
}
