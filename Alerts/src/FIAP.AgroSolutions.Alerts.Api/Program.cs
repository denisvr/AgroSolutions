using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Alerts.Infrastructure.Consumers;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence.Seed;
using FIAP.AgroSolutions.Alerts.Infrastructure.Queries;
using FIAP.AgroSolutions.Alerts.Infrastructure.Repositories;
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

builder.Services.AddControllers()
    .AddJsonOptions(o =>
    {
        o.JsonSerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
    });
builder.Services.AddEndpointsApiExplorer();

var tenantId = config["AzureAd:TenantId"] ?? throw new Exception("Missing AzureAd:TenantId");
var swaggerClientId = config["SwaggerOAuth:ClientId"] ?? throw new Exception("Missing SwaggerOAuth:ClientId");
// Audience/Resource (agro-swagger-api)
var apiAudience = builder.Configuration["SwaggerOAuth:ApiAudience"]
    ?? throw new Exception("Missing SwaggerOAuth:ApiAudience (ex: api://a58b98d5-4077-4d24-b63f-43f11118f68a)");

// Nome do scope (bate com o Expose an API)
var scopeName = builder.Configuration["SwaggerOAuth:ScopeName"] ?? "api_access";
var fullScope = $"{apiAudience}/{scopeName}";

// Swagger + OAuth
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "AgroSolutions Alerts API", Version = "v1" });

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

// DB
builder.Services.AddDbContext<AlertsDbContext>(o => o.UseSqlServer(config.GetConnectionString("AlertsDb")));

// DI
builder.Services.AddScoped<IAlertRepository, AlertRepository>();
builder.Services.AddScoped<IFieldStateRepository, FieldStateRepository>();
builder.Services.AddScoped<IAlertRuleRepository, AlertRuleRepository>();
builder.Services.AddScoped<IReadingsQuery, ReadingsQuery>();

builder.Services.AddScoped<AlertEngineService>();
builder.Services.AddScoped<AlertsQueryService>();
builder.Services.AddScoped<AlertsCommandService>();
builder.Services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<AlertsDbContext>());

builder.Services.AddScoped<ISensorReadingsQuery, SensorReadingsQuery>();
builder.Services.AddScoped<SensorsQueryService>();
builder.Services.AddScoped<RuleEngineQueryService>();



// NOTE: SensorStaleWorker desativado temporariamente.
// Ele gera alertas "SensorStale" via job (sem depender de novas leituras), mas sem auto-resolve
// esses alertas ficam ativos e acabam virando falso positivo durante demo/hackathon.
// Reativar quando houver estratégia de resolução/expiração (auto-resolve) ou ajuste de regras/cooldown.
// builder.Services.AddHostedService<SensorStaleWorker>();

// Rabbit Consumer
builder.Services.AddHostedService<SensorReadingConsumer>();

// Auth
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddMicrosoftIdentityWebApi(config.GetSection("AzureAd"));

// Garante que a API aceita tokens cujo aud = api://a58b...
builder.Services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
{
    options.TokenValidationParameters ??= new TokenValidationParameters();
    options.TokenValidationParameters.ValidateAudience = true;
    options.TokenValidationParameters.ValidAudience = apiAudience;
});

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("access_as_user", policy =>
        policy.RequireAssertion(ctx =>
        {
            // delegated scopes
            var scp = ctx.User.FindFirst("scp")?.Value ?? "";
            if (scp.Split(' ', StringSplitOptions.RemoveEmptyEntries)
                   .Contains("access_as_user"))
            {
                return true;
            }

            // app roles (se você usar no futuro)
            var roles = ctx.User.FindAll("roles").Select(r => r.Value);
            return roles.Contains("access_as_user");
        }));
});

// CORS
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

// OpenTelemetry (Metrics)
var serviceName = config["OTEL_SERVICE_NAME"] ?? "agro-alerts";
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

// HealthChecks
builder.Services.AddHealthChecks()
    .AddSqlServer(
        connectionString: config.GetConnectionString("AlertsDb")!,
        name: "sqlserver",
        tags: new[] { "ready" });

var app = builder.Build();

// Migrations
var runMigrations = config.GetValue<bool>("RunMigrations");
if (runMigrations)
{
    using var scopeSvc = app.Services.CreateScope();
    var db = scopeSvc.ServiceProvider.GetRequiredService<AlertsDbContext>();
    await db.Database.MigrateAsync();

    if (app.Environment.IsDevelopment())
    {
        await RulesSeeder.SeedAsync(db);
    }
}

app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "Alerts API v1");
    c.OAuthClientId(swaggerClientId);
    c.OAuthUsePkce();
    c.OAuthScopeSeparator(" ");
});

app.UseCors("CorsPolicy");
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

// Health endpoints
// LIVE: processo está de pé (não testa dependências)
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

// READY: testa dependências tagged "ready"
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

// Alias pra compatibilidade com o que você já usava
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