using FIAP.AgroSolutions.Messaging.Fields;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.DependencyInjection;

namespace FIAP.AgroSolutions.ServiceDefaults;

/// <summary>
/// Lets only the owner of the field in the "fieldId" parameter reach the action. Everyone else
/// gets a 404, the same answer as for a field that does not exist.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class OwnedFieldAttribute : ActionFilterAttribute
{
    public override async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        // An action without the parameter fails instead of running unprotected.
        var fieldId = (Guid)context.ActionArguments["fieldId"]!;
        var http = context.HttpContext;
        var fields = http.RequestServices.GetRequiredService<IKnownFields>();

        if (await fields.IsOwnedByAsync(fieldId, http.User.GetUserId(), http.RequestAborted))
        {
            await next();
            return;
        }

        context.Result = new NotFoundResult();
    }
}
