using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.External;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Outbox;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Identity.Web;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();

var tenantId = config["AzureAd:TenantId"] ?? throw new Exception("Missing AzureAd:TenantId");
var swaggerClientId = config["SwaggerOAuth:ClientId"] ?? throw new Exception("Missing SwaggerOAuth:ClientId");

// Audience/Resource (agro-swagger-api)
var apiAudience = builder.Configuration["SwaggerOAuth:ApiAudience"]
    ?? throw new Exception("Missing SwaggerOAuth:ApiAudience (ex: api://a58b98d5-4077-4d24-b63f-43f11118f68a)");

// Nome do scope (bate com o Expose an API)
var scopeName = builder.Configuration["SwaggerOAuth:ScopeName"] ?? "api_access";
var fullScope = $"{apiAudience}/{scopeName}";

// --------------------
// Swagger + OAuth
// --------------------
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "AgroSolutions Sensor Ingestion API", Version = "v1" });

    c.AddSecurityDefinition("oauth2", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.OAuth2,
        Flows = new OpenApiOAuthFlows
        {
            AuthorizationCode = new OpenApiOAuthFlow
            {
                AuthorizationUrl = new Uri($"https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/authorize"),
                TokenUrl = new Uri($"https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/token"),
                Scopes = new Dictionary<string, string> { [fullScope] = "Access AgroSolutions APIs" }
            }
        }
    });

    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference
                {
                    Type = ReferenceType.SecurityScheme,
                    Id = "oauth2"
                }
            },
            new[] { fullScope }
        }
    });
});

// --------------------
// DB
// --------------------
builder.Services.AddDbContext<IngestionDbContext>(o =>
    o.UseSqlServer(config.GetConnectionString("SensorIngestionDb")));

// --------------------
// DI
// --------------------
builder.Services.AddScoped<IReadingRepository, ReadingRepository>();
builder.Services.AddScoped<IOutboxWriter, OutboxWriter>();
builder.Services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<IngestionDbContext>());
builder.Services.AddScoped<ReadingService>();
builder.Services.AddScoped<SensorSimulatorService>();
builder.Services.AddHostedService<OutboxPublisher>();

// --------------------
// Auth
// --------------------
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddMicrosoftIdentityWebApi(config.GetSection("AzureAd"));

builder.Services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
{
    options.TokenValidationParameters ??= new TokenValidationParameters();
    options.TokenValidationParameters.ValidateAudience = true;
    options.TokenValidationParameters.ValidAudience = apiAudience;
});

// exigir scope
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy(scopeName, policy =>
        policy.RequireAssertion(ctx =>
        {
            var scp = ctx.User.FindFirst("scp")?.Value ?? "";
            if (scp.Split(' ', StringSplitOptions.RemoveEmptyEntries).Contains(scopeName))
            {
                return true;
            }

            var roles = ctx.User.FindAll("roles").Select(r => r.Value);
            return roles.Contains(scopeName);
        }));
});

// --------------------
// CORS
// --------------------
builder.Services.AddCors(options =>
{
    options.AddPolicy("CorsPolicy", p =>
    {
        var origins = builder.Configuration
            .GetSection("Cors:AllowedOrigins")
            .Get<string[]>() ?? Array.Empty<string>();

        p.WithOrigins(origins)
         .AllowAnyHeader()
         .AllowAnyMethod();
    });
});

// --------------------
// OpenTelemetry (Metrics)
// --------------------
var serviceName = config["OTEL_SERVICE_NAME"] ?? "agro-sensor-ingestion";
var deploymentEnv = config["OTEL_ENVIRONMENT"]
    ?? config["ASPNETCORE_ENVIRONMENT"]
    ?? "Development";

builder.Services.AddOpenTelemetry()
    .ConfigureResource(r => r.AddService(serviceName: serviceName)
                             .AddAttributes(new[]
                             {
                                 new KeyValuePair<string, object>("deployment.environment", deploymentEnv),
                             }))
    .WithMetrics(metrics =>
    {
        metrics
            .AddAspNetCoreInstrumentation()
            .AddHttpClientInstrumentation()
            .AddRuntimeInstrumentation()
            .AddPrometheusExporter();
    });

// --------------------
// HealthChecks (ready = DB only)
// --------------------
builder.Services.AddHealthChecks()
    .AddSqlServer(
        connectionString: config.GetConnectionString("SensorIngestionDb")!,
        name: "sqlserver",
        tags: new[] { "ready" });


builder.Services.AddHttpClient<IWeatherHistoryClient, OpenMeteoWeatherHistoryClient>(c =>
{
    c.BaseAddress = new Uri("https://archive-api.open-meteo.com/");
    c.Timeout = TimeSpan.FromSeconds(20);
});

var app = builder.Build();

// --------------------
// Migrations
// --------------------
var runMigrations = config.GetValue<bool>("RunMigrations");
if (runMigrations)
{
    await DatabaseInitializer.EnsureDatabaseMigratedAsync(app.Services);
}

app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "Sensor Ingestion API v1");
    c.OAuthClientId(swaggerClientId);
    c.OAuthUsePkce();
    c.OAuthScopeSeparator(" ");
});

app.UseCors("CorsPolicy");
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// --------------------
// Health endpoints
// --------------------
app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    Predicate = _ => false,
    ResultStatusCodes =
    {
        [HealthStatus.Healthy] = StatusCodes.Status200OK,
        [HealthStatus.Degraded] = StatusCodes.Status200OK,
        [HealthStatus.Unhealthy] = StatusCodes.Status200OK
    },
    ResponseWriter = async (ctx, _) => await ctx.Response.WriteAsync("live")
}).AllowAnonymous();

app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    Predicate = r => r.Tags.Contains("ready"),
    ResultStatusCodes =
    {
        [HealthStatus.Healthy] = StatusCodes.Status200OK,
        [HealthStatus.Degraded] = StatusCodes.Status200OK,
        [HealthStatus.Unhealthy] = StatusCodes.Status503ServiceUnavailable
    }
}).AllowAnonymous();

// Alias compatível
app.MapHealthChecks("/health", new HealthCheckOptions
{
    Predicate = r => r.Tags.Contains("ready"),
    ResultStatusCodes =
    {
        [HealthStatus.Healthy] = StatusCodes.Status200OK,
        [HealthStatus.Degraded] = StatusCodes.Status200OK,
        [HealthStatus.Unhealthy] = StatusCodes.Status503ServiceUnavailable
    }
}).AllowAnonymous();

// --------------------
// Metrics
// --------------------
app.MapPrometheusScrapingEndpoint("/metrics").AllowAnonymous();

app.Run();
