using Microsoft.AspNetCore.Mvc.ActionConstraints;
using Microsoft.AspNetCore.Mvc.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using System.Net.Http.Json;

namespace FIAP.AgroSolutions.Testing;

/// <summary>
/// An endpoint named as the API declares it, such as "GET /api/fields/{fieldId:guid}/status".
/// Listing what the API declares lets a test fail when a new endpoint is not covered.
/// </summary>
public sealed record Endpoint(string Name, string Query = "", object? Body = null)
{
    public static IEnumerable<string> DeclaredBy(IServiceProvider services) =>
        from action in services.GetRequiredService<IActionDescriptorCollectionProvider>().ActionDescriptors.Items
        from method in action.ActionConstraints!.OfType<HttpMethodActionConstraint>().Single().HttpMethods
        select $"{method} /{action.AttributeRouteInfo!.Template}";

    /// <param name="ids">Values for the names between braces, in the path and in the query.</param>
    public Task<HttpResponseMessage> CallAsync(HttpClient client, params (string Name, Guid Value)[] ids)
    {
        var (method, path) = (Name.Split(' ')[0], Name.Split(' ')[1] + Query);
        foreach (var (name, value) in ids)
        {
            path = path.Replace($"{{{name}:guid}}", value.ToString()).Replace($"{{{name}}}", value.ToString());
        }

        return client.SendAsync(new HttpRequestMessage(new HttpMethod(method), path)
        {
            Content = Body is null ? null : JsonContent.Create(Body, Body.GetType())
        });
    }

    public override string ToString() => Name;
}
