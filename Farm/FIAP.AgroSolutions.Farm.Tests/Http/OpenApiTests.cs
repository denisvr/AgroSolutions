using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using FIAP.AgroSolutions.Testing;

namespace FIAP.AgroSolutions.Farm.Tests.Http;

public class OpenApiTests(ApiFactory<Program, FarmDbContext> api) : IClassFixture<ApiFactory<Program, FarmDbContext>>
{
    [Fact]
    public Task The_committed_openapi_document_is_up_to_date() =>
        OpenApiSnapshot.ShouldMatchAsync(api.CreateClient(), "farm");
}
