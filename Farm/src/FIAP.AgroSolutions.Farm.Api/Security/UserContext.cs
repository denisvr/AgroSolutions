using System.Security.Claims;

namespace FIAP.AgroSolutions.Farm.Api.Security
{
    public static class UserContext
    {
        public static Guid GetUserId(HttpContext httpContext)
        {
            var raw =
                httpContext.User.FindFirstValue("oid")
                ?? httpContext.User.FindFirstValue(
                    "http://schemas.microsoft.com/identity/claims/objectidentifier");

            if (string.IsNullOrWhiteSpace(raw))
            {
                throw new UnauthorizedAccessException("Token sem oid/objectidentifier.");
            }

            if (!Guid.TryParse(raw, out var userId))
            {
                throw new UnauthorizedAccessException(
                    $"oid não é GUID: {raw}");
            }

            return userId;
        }
    }
}