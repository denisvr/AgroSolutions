using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Hosting;
#if DEBUG
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.SwaggerGen;
using System.Security.Claims;
using System.Text.Encodings.Web;
#endif

namespace FIAP.AgroSolutions.ServiceDefaults;

/// <summary>
/// Sign-in without a password, for running the system on a developer machine with no Entra ID tenant.
/// The code exists only in Debug builds and runs only in the Development environment.
/// </summary>
internal static class DevelopmentSignIn
{
    public const string Setting = "DevelopmentSignIn";

    public static void Add(WebApplicationBuilder builder)
    {
#if DEBUG
        if (builder.Environment.IsDevelopment())
        {
            builder.Services
                .AddAuthentication(DevelopmentSignInHandler.SchemeName)
                .AddScheme<AuthenticationSchemeOptions, DevelopmentSignInHandler>(DevelopmentSignInHandler.SchemeName, null);
            builder.Services.Configure<SwaggerGenOptions>(AddToSwagger);
            return;
        }
#endif
        // Stopping is safer than starting with a sign-in the configuration did not ask for.
        throw new InvalidOperationException(
            $"{Setting} is enabled, but it only works in a Debug build running in the Development environment. " +
            $"Remove the {Setting} setting to use Entra ID.");
    }

#if DEBUG
    // Adds an entry to the Authorize button, so that Swagger can call the API as a development user.
    private static void AddToSwagger(SwaggerGenOptions options)
    {
        const string name = DevelopmentSignInHandler.SchemeName;

        options.AddSecurityDefinition(name, new OpenApiSecurityScheme
        {
            Type = SecuritySchemeType.ApiKey,
            In = ParameterLocation.Header,
            Name = "Authorization",
            // Swagger shows it as Markdown, which drops anything between < and >.
            Description = "The whole value, such as `Development 11111111-1111-4111-8111-111111111111`"
        });
        options.AddSecurityRequirement(new OpenApiSecurityRequirement
        {
            {
                new OpenApiSecurityScheme
                {
                    Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = name }
                },
                []
            }
        });
    }
#endif
}

#if DEBUG
/// <summary>Signs in the user named in "Authorization: Development &lt;user id&gt;".</summary>
internal sealed class DevelopmentSignInHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "Development";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var header = Request.Headers.Authorization.ToString().Split(' ', 2);
        if (header.Length != 2 || !header[0].Equals(SchemeName, StringComparison.OrdinalIgnoreCase))
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }

        if (!Guid.TryParse(header[1], out var userId))
        {
            return Task.FromResult(AuthenticateResult.Fail("The user ID is not a GUID."));
        }

        var identity = new ClaimsIdentity([new Claim("oid", userId.ToString())], SchemeName);
        var ticket = new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName);
        return Task.FromResult(AuthenticateResult.Success(ticket));
    }
}
#endif
