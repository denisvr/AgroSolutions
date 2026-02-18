using FIAP.AgroSolutions.Farm.Application.Abstractions;
using FIAP.AgroSolutions.Farm.Application.Services;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence.Seed;
using FIAP.AgroSolutions.Farm.Infrastructure.Repositories;
using FIAP.AgroSolutions.Farm.Infrastructure.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Identity.Web;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;
using OpenTelemetry.Metrics;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();

var tenantId = builder.Configuration["AzureAd:TenantId"] ?? throw new Exception("Missing AzureAd:TenantId");
var swaggerClientId = builder.Configuration["SwaggerOAuth:ClientId"] ?? throw new Exception("Missing SwaggerOAuth:ClientId");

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
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "AgroSolutions Farm API", Version = "v1" });

    c.AddSecurityDefinition("oauth2", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.OAuth2,
        Flows = new OpenApiOAuthFlows
        {
            AuthorizationCode = new OpenApiOAuthFlow
            {
                AuthorizationUrl = new Uri($"https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/authorize"),
                TokenUrl = new Uri($"https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/token"),
                Scopes = new Dictionary<string, string>
                {
                    [fullScope] = "Access AgroSolutions APIs"
                }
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

// --------------------
// DB
// --------------------
builder.Services.AddDbContext<FarmDbContext>(opt =>
    opt.UseSqlServer(builder.Configuration.GetConnectionString("FarmDb")));

// --------------------
// DI
// --------------------
builder.Services.AddScoped<IFarmService, FarmService>();
builder.Services.AddScoped<IFarmRepository, FarmRepository>();
builder.Services.AddScoped<IFieldRepository, FieldRepository>();

builder.Services.AddMemoryCache();

builder.Services.AddHttpClient("openmeteo", c =>
{
    c.BaseAddress = new Uri("https://api.open-meteo.com/");
});

// DI
builder.Services.AddScoped<IWeatherQueryService, WeatherQueryService>();

// --------------------
// Auth (Microsoft.Identity.Web)
// --------------------
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddMicrosoftIdentityWebApi(builder.Configuration.GetSection("AzureAd"));

// Garante que a API aceita tokens cujo aud = api://a58b...
builder.Services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
{
    options.TokenValidationParameters ??= new TokenValidationParameters();
    options.TokenValidationParameters.ValidateAudience = true;
    options.TokenValidationParameters.ValidAudience = apiAudience;
});

// Policy opcional (se você quiser proteger por scope)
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
// OpenTelemetry
// --------------------


builder.Services.AddOpenTelemetry()
    .WithMetrics(metrics =>
    {
        metrics
            .AddAspNetCoreInstrumentation()
            .AddHttpClientInstrumentation()
            .AddRuntimeInstrumentation()
            .AddPrometheusExporter();
    });


var app = builder.Build();

// Migrations
var runMigrations = builder.Configuration.GetValue<bool>("RunMigrations");

if (runMigrations)
{
    using var scopeSvc = app.Services.CreateScope();
    var db = scopeSvc.ServiceProvider.GetRequiredService<FarmDbContext>();
    await db.Database.MigrateAsync();

    if (app.Environment.IsDevelopment())
    {
        await SeedData.EnsureSeededAsync(db);
    }
}

app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "Farm API v1");
    c.OAuthClientId(swaggerClientId);
    c.OAuthUsePkce();
    c.OAuthScopeSeparator(" ");
});

app.UseCors("CorsPolicy");
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapGet("/health", () => Results.Ok("ok"));

app.MapPrometheusScrapingEndpoint("/metrics").AllowAnonymous();

app.Run();
