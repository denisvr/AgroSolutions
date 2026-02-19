namespace FIAP.AgroSolutions.Users.Domain.Entities;

public class UserLoginHistory
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }
    public User User { get; set; } = default!;

    public DateTime LoginAtUtc { get; set; } = DateTime.UtcNow;

    public string? Ip { get; set; }
    public string? UserAgent { get; set; }
}
