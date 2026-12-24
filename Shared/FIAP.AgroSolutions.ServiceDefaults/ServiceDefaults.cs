using FIAP.AgroSolutions.Messaging;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Identity.Web;
using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.SwaggerGen;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace FIAP.AgroSolutions.ServiceDefaults;

/// <summary>
/// What every API needs and none should define differently: sign-in, error responses,
/// CORS, Swagger, metrics, traces and health checks.
/// </summary>
public static class ServiceDefaults
{
    private const string CorsPolicy = "CorsPolicy";
    private const string ReadyTag = "ready";

    /// <param name="title">Name shown in Swagger, such as "Farm API".</param>
    /// <param name="serviceName">Name used in metrics and traces, such as "agro-farm".</param>
    /// <param name="connectionStringName">Database checked by the readiness endpoint.</param>
    public static WebApplicationBuilder AddServiceDefaults(
        this WebApplicationBuilder builder, string title, string serviceName, string connectionStringName)
    {
        var config = builder.Configuration;

        builder.Services.AddControllers()
            .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new UtcDateTimeConverter()));
        builder.Services.AddProblemDetails();

        if (config.GetValue<bool>(DevelopmentSignIn.Setting))
        {
            DevelopmentSignIn.Add(builder);
        }
        else
        {
            AddEntraSignIn(builder.Services, config);
        }

        AddDefaultPolicy(builder.Services);
        AddSwagger(builder.Services, config, title);

        var origins = config.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        builder.Services.AddCors(o => o.AddPolicy(CorsPolicy, p =>
            p.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod()));

        builder.Services.AddOpenTelemetry()
            .ConfigureResource(r => r
                .AddService(config["OTEL_SERVICE_NAME"] ?? serviceName)
                .AddAttributes([new("deployment.environment",
                    config["OTEL_ENVIRONMENT"] ?? builder.Environment.EnvironmentName)]))
            .WithMetrics(m => m
                .AddAspNetCoreInstrumentation()
                .AddHttpClientInstrumentation()
                .AddRuntimeInstrumentation()
                .AddPrometheusExporter())
            .WithTracing(t =>
            {
                t.AddAspNetCoreInstrumentation(o => o.Filter = http => !IsOperational(http.Request.Path))
                    .AddHttpClientInstrumentation()
                    .AddSource(MessagingTelemetry.SourceName);

                // Without somewhere to send them, the spans stay in the process and nothing fails.
                if (!string.IsNullOrEmpty(config["OTEL_EXPORTER_OTLP_ENDPOINT"]))
                {
                    t.AddOtlpExporter();
                }
            });

        builder.Services.AddHealthChecks()
            .AddSqlServer(Required(config, $"ConnectionStrings:{connectionStringName}"), name: "sqlserver", tags: [ReadyTag]);

        return builder;
    }

    public static WebApplication UseServiceDefaults(this WebApplication app)
    {
        // First, so that it also covers failures in the steps below.
        app.UseExceptionHandler();

        app.UseSwagger();
        app.UseSwaggerUI(c =>
        {
            c.OAuthClientId(app.Configuration["SwaggerOAuth:ClientId"]);
            c.OAuthUsePkce();
            c.OAuthScopeSeparator(" ");
        });

        app.UseCors(CorsPolicy);
        app.UseAuthentication();
        app.UseAuthorization();

        app.MapControllers();

        // Live: the process responds. Ready: its database does too.
        app.MapHealthChecks("/health/live", new HealthCheckOptions
        {
            Predicate = _ => false,
            ResponseWriter = (ctx, _) => ctx.Response.WriteAsync("live")
        }).AllowAnonymous();

        var ready = new HealthCheckOptions { Predicate = c => c.Tags.Contains(ReadyTag) };
        app.MapHealthChecks("/health/ready", ready).AllowAnonymous();
        app.MapHealthChecks("/health", ready).AllowAnonymous();

        app.MapPrometheusScrapingEndpoint("/metrics").AllowAnonymous();

        return app;
    }

    // Called every few seconds by probes and by Prometheus.
    private static bool IsOperational(PathString path) =>
        path.StartsWithSegments("/health") || path.StartsWithSegments("/metrics");

    private static void AddEntraSignIn(IServiceCollection services, IConfiguration config)
    {
        services
            .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddMicrosoftIdentityWebApi(config.GetSection("AzureAd"));

        // The APIs share one app registration, so the audience is not each API's own client ID.
        var audience = Required(config, "SwaggerOAuth:ApiAudience");
        services.Configure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, o =>
        {
            o.TokenValidationParameters.ValidateAudience = true;
            o.TokenValidationParameters.ValidAudience = audience;
        });
    }

    private static void AddDefaultPolicy(IServiceCollection services)
    {
        services.AddAuthorizationBuilder().SetDefaultPolicy(new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .RequireAssertion(c => c.User.FindUserId() is not null)
            .Build());
    }

    private static void AddSwagger(IServiceCollection services, IConfiguration config, string title)
    {
        var tenantId = Required(config, "AzureAd:TenantId");
        var scope = $"{Required(config, "SwaggerOAuth:ApiAudience")}/{config["SwaggerOAuth:ScopeName"] ?? "api_access"}";
        var authority = $"https://login.microsoftonline.com/{tenantId}/oauth2/v2.0";

        services.AddEndpointsApiExplorer();
        services.AddSwaggerGen(c =>
        {
            c.SwaggerDoc("v1", new OpenApiInfo { Title = $"AgroSolutions {title}", Version = "v1" });

            // Os tipos do front-end são gerados deste documento: o que nunca é nulo precisa estar dito.
            c.SupportNonNullableReferenceTypes();
            c.SchemaFilter<RequireNonNullableProperties>();

            c.AddSecurityDefinition("oauth2", new OpenApiSecurityScheme
            {
                Type = SecuritySchemeType.OAuth2,
                Flows = new OpenApiOAuthFlows
                {
                    AuthorizationCode = new OpenApiOAuthFlow
                    {
                        AuthorizationUrl = new Uri($"{authority}/authorize"),
                        TokenUrl = new Uri($"{authority}/token"),
                        Scopes = new Dictionary<string, string> { [scope] = "Access AgroSolutions APIs" }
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
                    [scope]
                }
            });
        });
    }

    private static string Required(IConfiguration config, string key) =>
        config[key] ?? throw new InvalidOperationException($"Missing configuration: {key}");

    private sealed class RequireNonNullableProperties : ISchemaFilter
    {
        public void Apply(OpenApiSchema schema, SchemaFilterContext context)
        {
            foreach (var (name, property) in schema.Properties)
            {
                if (!property.Nullable)
                {
                    schema.Required.Add(name);
                }
            }
        }
    }
}
