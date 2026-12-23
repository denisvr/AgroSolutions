using FIAP.AgroSolutions.Messaging;
using FIAP.AgroSolutions.Messaging.Fields;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;

namespace FIAP.AgroSolutions.Testing;

/// <summary>
/// Runs a real API in memory, with SQLite instead of SQL Server, a test sign-in
/// instead of Entra ID, and without the background workers that need RabbitMQ.
/// </summary>
public class ApiFactory<TProgram, TDbContext> : WebApplicationFactory<TProgram>
    where TProgram : class
    where TDbContext : DbContext
{
    private readonly SqliteConnection _connection = new("Data Source=:memory:");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        _connection.Open();

        builder.UseEnvironment("Testing");
        builder.UseSetting("RunMigrations", "false");

        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<DbContextOptions<TDbContext>>();
            services.RemoveAll<IDbContextOptionsConfiguration<TDbContext>>();
            services.AddDbContext<TDbContext>(o => o.UseSqlite(_connection));

            var workers = services
                .Where(d => d.ServiceType == typeof(IHostedService)
                    && (d.ImplementationType ?? d.ImplementationFactory!.GetType().GenericTypeArguments[1])
                        .Namespace?.StartsWith("FIAP.") == true)
                .ToList();
            workers.ForEach(w => services.Remove(w));

            services.AddAuthentication(TestAuthHandler.Scheme)
                .AddScheme<Microsoft.AspNetCore.Authentication.AuthenticationSchemeOptions, TestAuthHandler>(
                    TestAuthHandler.Scheme, null);
        });
    }

    protected override IHost CreateHost(IHostBuilder builder)
    {
        var host = base.CreateHost(builder);

        using var scope = host.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<TDbContext>().Database.EnsureCreated();

        return host;
    }

    public HttpClient CreateClientFor(Guid userId)
    {
        var client = CreateClient();
        client.DefaultRequestHeaders.Add(TestAuthHandler.UserHeader, userId.ToString());
        return client;
    }

    /// <summary>Tells the API about a field, the way the queue does.</summary>
    public async Task AnnounceFieldAsync(Guid fieldId, Guid ownerUserId, bool deleted = false)
    {
        using var scope = Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<IMessageHandler<FieldChanged>>()
            .HandleAsync(new FieldChanged(fieldId, ownerUserId, deleted), default);
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        _connection.Dispose();
    }
}
