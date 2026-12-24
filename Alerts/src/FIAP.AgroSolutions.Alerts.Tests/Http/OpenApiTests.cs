using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence;
using FIAP.AgroSolutions.Testing;

namespace FIAP.AgroSolutions.Alerts.Tests.Http;

public class OpenApiTests(ApiFactory<Program, AlertsDbContext> api) : IClassFixture<ApiFactory<Program, AlertsDbContext>>
{
    [Fact]
    public Task The_committed_openapi_document_is_up_to_date() =>
        OpenApiSnapshot.ShouldMatchAsync(api.CreateClient(), "alerts");
}
