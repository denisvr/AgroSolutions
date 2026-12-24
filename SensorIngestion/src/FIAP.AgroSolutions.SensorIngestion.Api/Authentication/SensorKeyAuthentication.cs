using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;
using Microsoft.OpenApi.Models;
using Swashbuckle.AspNetCore.SwaggerGen;
using System.Security.Claims;
using System.Text.Encodings.Web;

namespace FIAP.AgroSolutions.SensorIngestion.Api.Authentication;

/// <summary>
/// Entrada dos sensores: o cabeçalho X-Sensor-Key, aceito só nas ações marcadas com a política
/// <see cref="ReadingSender"/>. Quem manda o cabeçalho é tratado só como sensor, mesmo que mande
/// também um token; sem o cabeçalho, vale o login normal da API.
/// </summary>
public static class SensorKeyAuthentication
{
    public const string Header = "X-Sensor-Key";

    /// <summary>Política de quem pode mandar leituras: o produtor ou o sensor do talhão.</summary>
    public const string ReadingSender = "ReadingSender";

    private const string Scheme = "SensorKey";
    private const string FieldClaim = "sensor_field_id";

    public static IServiceCollection AddSensorKeyAuthentication(this IServiceCollection services)
    {
        services.AddAuthentication()
            .AddScheme<AuthenticationSchemeOptions, Handler>(Scheme, null)
            // Escolhe um dos dois logins: o padrão muda conforme o ambiente, por isso é lido na hora.
            .AddPolicyScheme(ReadingSender, null, o => o.ForwardDefaultSelector = http =>
                http.Request.Headers.ContainsKey(Header)
                    ? Scheme
                    : http.RequestServices.GetRequiredService<IOptions<AuthenticationOptions>>().Value.DefaultScheme);

        services.AddAuthorizationBuilder().AddPolicy(ReadingSender, p => p
            .AddAuthenticationSchemes(ReadingSender)
            .RequireAuthenticatedUser()
            .RequireAssertion(c => c.User.GetSensorFieldId() is not null || c.User.HasUserId()));

        return services;
    }

    /// <summary>O talhão da chave, ou nulo quando quem chama não é um sensor.</summary>
    public static Guid? GetSensorFieldId(this ClaimsPrincipal user) =>
        Guid.TryParse(user.FindFirstValue(FieldClaim), out var fieldId) ? fieldId : null;

    private sealed class Handler(
        IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder,
        SensorKeyService keys)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            if (!Request.Headers.TryGetValue(Header, out var secret))
            {
                return AuthenticateResult.NoResult();
            }

            var fieldId = await keys.FindFieldAsync(secret.ToString(), Context.RequestAborted);
            if (fieldId is null)
            {
                return AuthenticateResult.Fail("Unknown sensor key.");
            }

            try
            {
                await keys.MarkUsedAsync(fieldId.Value, secret.ToString(), Context.RequestAborted);
            }
            // O último uso é só informativo: não vale perder uma leitura por causa dele.
            catch (Exception ex) when (!Context.RequestAborted.IsCancellationRequested)
            {
                Logger.LogWarning(ex, "Não foi possível gravar o último uso da chave do talhão {FieldId}.", fieldId);
            }

            var identity = new ClaimsIdentity([new Claim(FieldClaim, fieldId.Value.ToString())], Scheme.Name);
            return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
        }
    }
}

/// <summary>Mostra o cabeçalho do sensor no Swagger, só onde ele é aceito.</summary>
public sealed class SensorKeyHeaderInSwagger : IOperationFilter
{
    public void Apply(OpenApiOperation operation, OperationFilterContext context)
    {
        if (!context.MethodInfo.GetCustomAttributes(true)
                .OfType<AuthorizeAttribute>()
                .Any(a => a.Policy == SensorKeyAuthentication.ReadingSender))
        {
            return;
        }

        operation.Parameters ??= [];
        operation.Parameters.Add(new OpenApiParameter
        {
            Name = SensorKeyAuthentication.Header,
            In = ParameterLocation.Header,
            Required = false,
            Description = "Chave do sensor do talhão, no lugar do login.",
            Schema = new OpenApiSchema { Type = "string" }
        });
    }
}
