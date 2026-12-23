using System.Security.Claims;

namespace FIAP.AgroSolutions.ServiceDefaults;

public static class UserIdentity
{
    /// <summary>The user ID in the token. Sign-in refuses a token without it.</summary>
    public static Guid GetUserId(this ClaimsPrincipal user) =>
        user.FindUserId() ?? throw new InvalidOperationException("The token has no user ID.");

    internal static Guid? FindUserId(this ClaimsPrincipal user)
    {
        var id = user.FindFirstValue("oid")
            ?? user.FindFirstValue("http://schemas.microsoft.com/identity/claims/objectidentifier");

        return Guid.TryParse(id, out var userId) ? userId : null;
    }
}
