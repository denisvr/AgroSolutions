using FIAP.AgroSolutions.Users.Application.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;

[ApiController]
[Route("api/users")]
public class UsersController : ControllerBase
{
    private readonly UsersService _users;

    public UsersController(UsersService users) => _users = users;

    [Authorize]
    [HttpPost("login")]
    public async Task<IActionResult> Login(CancellationToken ct)
    {
        var entraObjectId =
            User.FindFirstValue("oid")
            ?? User.FindFirstValue("http://schemas.microsoft.com/identity/claims/objectidentifier")
            ?? User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? User.FindFirstValue("sub");

        if (string.IsNullOrWhiteSpace(entraObjectId))
        {
            return Unauthorized(new { message = "Token sem oid/objectidentifier/sub" });
        }

        var email =
            User.FindFirstValue("preferred_username")
            ?? User.FindFirstValue(ClaimTypes.Email)
            ?? User.FindFirstValue("http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress")
            ?? "";

        var name =
            User.FindFirstValue("name")
            ?? User.FindFirstValue(ClaimTypes.Name)
            ?? User.FindFirstValue("http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname")
            ?? "";

        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        var userAgent = Request.Headers.UserAgent.ToString();

        var resp = await _users.EntraLoginAsync(entraObjectId, name, email, ip, userAgent, ct);
        return Ok(resp);
    }

    [Authorize]
    [HttpGet("me")]
    public IActionResult Me()
    {
        // Entra ID (v2 costuma vir "oid", mas às vezes vem como URI)
        var userId =
            User.FindFirstValue("oid")
            ?? User.FindFirstValue("http://schemas.microsoft.com/identity/claims/objectidentifier")
            ?? User.FindFirstValue(ClaimTypes.NameIdentifier)  // fallback
            ?? User.FindFirstValue("sub");                     // fallback B2C

        if (string.IsNullOrWhiteSpace(userId))
        {
            return Unauthorized(new { message = "Token sem oid/objectidentifier/sub" });
        }

        var email =
            User.FindFirstValue("preferred_username")
            ?? User.FindFirstValue(ClaimTypes.Email)
            ?? User.FindFirstValue("http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress");

        var name =
            User.FindFirstValue("name")
            ?? User.FindFirstValue(ClaimTypes.Name)
            ?? User.FindFirstValue("http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname");

        return Ok(new { userId, name, email });
    }
}
