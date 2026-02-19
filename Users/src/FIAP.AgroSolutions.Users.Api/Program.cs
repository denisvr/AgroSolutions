using FIAP.AgroSolutions.Users.Application.Abstractions;
using FIAP.AgroSolutions.Users.Application.Services;
using FIAP.AgroSolutions.Users.Infrastructure.Persistence;
using FIAP.AgroSolutions.Users.Infrastructure.Repositories;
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

// Controllers
builder.Services.AddControllers()
    .AddJsonOptions(o =>
    {
        o.JsonSerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
    });

// =====================
// Auth (Entra ID)
// =====================
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddMicrosoftIdentityWebApi(config.GetSection("AzureAd"));

// (Recomendado) validar audience explicitamente, igual Alerts
var apiAudience = config["SwaggerOAuth:ApiAudience"]; // ex: api://xxxx
if (!string.IsNullOrWhiteSpace(apiAudience))
{
    builder.Services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
    {
        options.TokenValidationParameters ??= new TokenValidationParameters();
        options.TokenValidationParameters.ValidateAudience = true;
        options.TokenValidationParameters.ValidAudience = apiAudience;
    });
}

builder.Services.AddAuthorization();

// =====================
// DB (SQL Server)
// =====================
builder.Services.AddDbContext<UsersDbContext>(o =>
{
    var cs = config.GetConnectionString("UsersDb")
             ?? throw new Exception("Missing ConnectionStrings:UsersDb");
    o.UseSqlServer(cs);
});

// DI
builder.Services.AddScoped<IUserRepository, UserRepository>();
builder.Services.AddScoped<UsersService>();

// =====================
// CORS (FE cloud + ngrok)
// =====================
builder.Services.AddCors(options =>
{
    options.AddPolicy("CorsPolicy", p =>
    {
        var origins = config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        p.WithOrigins(origins)
         .AllowAnyHeader()
         .AllowAnyMethod();
    });
});

// =====================
// OpenTelemetry (metrics) - opcional mas útil (já é padrão no seu repo)
// =====================
var serviceName = config["OTEL_SERVICE_NAME"] ?? "agro-users";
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
            .AddRuntimeInstrumentation()
            .AddPrometheusExporter();
    });

// =====================
// HealthChecks (live/ready)
// =====================
builder.Services.AddHealthChecks()
    .AddSqlServer(
        connectionString: config.GetConnectionString("UsersDb")!,
        name: "sqlserver",
        tags: new[] { "ready" });

// =====================
// Swagger + OAuth (padronizado)
// =====================
builder.Services.AddEndpointsApiExplorer();

var tenantId = config["AzureAd:TenantId"] ?? throw new Exception("Missing AzureAd:TenantId");
var swaggerClientId = config["SwaggerOAuth:ClientId"] ?? throw new Exception("Missing SwaggerOAuth:ClientId");

// Audience/Resource (api://xxxx) -> use um valor separado pra não confundir com AzureAd:ClientId
var swaggerApiAudience = config["SwaggerOAuth:ApiAudience"]
    ?? throw new Exception("Missing SwaggerOAuth:ApiAudience (ex: api://xxxxxx)");

var scopeName = config["SwaggerOAuth:ScopeName"] ?? "access_as_user";
var fullScope = $"{swaggerApiAudience}/{scopeName}";

builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "AgroSolutions Users API", Version = "v1" });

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
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "oauth2" }
            },
            new[] { fullScope }
        }
    });
});

var app = builder.Build();

var runMigrations = builder.Configuration.GetValue<bool>("RunMigrations");

if (runMigrations)
{
    using var scopeSvc = app.Services.CreateScope();
    var db = scopeSvc.ServiceProvider.GetRequiredService<UsersDbContext>();
    await db.Database.MigrateAsync();
}


// Swagger
app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "Users API v1");
    c.OAuthClientId(swaggerClientId);
    c.OAuthUsePkce();
    c.OAuthScopeSeparator(" ");
});

// Pipeline
app.UseCors("CorsPolicy");
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Health endpoints (padrão “bom”)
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

// Alias simples (compat)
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

// Metrics
app.MapPrometheusScrapingEndpoint("/metrics").AllowAnonymous();

app.Run();
