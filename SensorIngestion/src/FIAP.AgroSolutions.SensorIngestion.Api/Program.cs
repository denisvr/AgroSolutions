using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Outbox;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Identity.Web;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();


var tenantId = config["AzureAd:TenantId"] ?? throw new Exception("Missing AzureAd:TenantId");
var apiClientId = config["AzureAd:ClientId"] ?? throw new Exception("Missing AzureAd:ClientId");
var swaggerClientId = config["SwaggerOAuth:ClientId"] ?? throw new Exception("Missing SwaggerOAuth:ClientId");
var scope = $"api://{apiClientId}/access_as_user";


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
                Scopes = new Dictionary<string, string> { [scope] = "Access API as user" }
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
            new[] { scope }
        }
    });
});

// Db 
builder.Services.AddDbContext<IngestionDbContext>(o =>
    o.UseSqlServer(config.GetConnectionString("SensorIngestionDb")));

//  DI
builder.Services.AddScoped<IReadingRepository, ReadingRepository>();
builder.Services.AddScoped<IOutboxWriter, OutboxWriter>();
builder.Services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<IngestionDbContext>());
builder.Services.AddScoped<ReadingService>();
builder.Services.AddScoped<SensorSimulatorService>();
builder.Services.AddHostedService<OutboxPublisher>();

//  Auth
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddMicrosoftIdentityWebApi(config.GetSection("AzureAd"));

// exigir scope access_as_user
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("access_as_user", policy =>
        policy.RequireAssertion(ctx =>
        {
            var scp = ctx.User.FindFirst("scp")?.Value ?? "";
            return scp.Split(' ', StringSplitOptions.RemoveEmptyEntries)
                      .Contains("access_as_user");
        }));
});

// CORS
builder.Services.AddCors(options =>
{
    options.AddPolicy("CorsPolicy", p =>
    {
        var origins = config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? Array.Empty<string>();
        p.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod();
    });
});

var app = builder.Build();

// Migrations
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
app.MapGet("/health", () => Results.Ok("ok"));

app.Run();
