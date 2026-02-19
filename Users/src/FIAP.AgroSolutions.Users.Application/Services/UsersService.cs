using FIAP.AgroSolutions.Users.Application.Abstractions;
using FIAP.AgroSolutions.Users.Application.DTOs;
using FIAP.AgroSolutions.Users.Domain.Entities;

namespace FIAP.AgroSolutions.Users.Application.Services;

public class UsersService
{
    private readonly IUserRepository _repo;

    public UsersService(IUserRepository repo) => _repo = repo;

    public async Task<UserResponse> CreateAsync(CreateUserRequest req, CancellationToken ct)
    {
        var existing = await _repo.GetByEmailAsync(req.Email, ct);
        if (existing != null)
        {
            throw new InvalidOperationException("Email already exists.");
        }

        var user = new User
        {
            Name = req.Name,
            Email = req.Email.Trim().ToLowerInvariant(),
        };

        await _repo.AddAsync(user, ct);
        await _repo.SaveChangesAsync(ct);

        return new UserResponse(user.Id, user.Name, user.Email, user.CreatedAtUtc);
    }

    public async Task<UserResponse?> GetByIdAsync(Guid id, CancellationToken ct)
    {
        var user = await _repo.GetByIdAsync(id, ct);
        return user == null ? null : new UserResponse(user.Id, user.Name, user.Email, user.CreatedAtUtc);
    }

    public async Task<UserResponse?> GetByEmailAsync(string email, CancellationToken ct)
    {
        var user = await _repo.GetByEmailAsync(email.Trim().ToLowerInvariant(), ct);
        return user == null ? null : new UserResponse(user.Id, user.Name, user.Email, user.CreatedAtUtc);
    }

    public async Task<UserResponse?> UpdateAsync(Guid id, UpdateUserRequest req, CancellationToken ct)
    {
        var user = await _repo.GetByIdAsync(id, ct);
        if (user == null)
        {
            return null;
        }

        user.Name = req.Name;
        user.UpdatedAtUtc = DateTime.UtcNow;

        await _repo.SaveChangesAsync(ct);
        return new UserResponse(user.Id, user.Name, user.Email, user.CreatedAtUtc);
    }

    public async Task<EntraLoginResponse> EntraLoginAsync(string entraObjectId, string name, string email, string? ip, string? userAgent, CancellationToken ct)
    {
        entraObjectId = entraObjectId.Trim();
        email = (email ?? "").Trim().ToLowerInvariant();
        name = (name ?? "").Trim();

        var user = await _repo.GetByEntraObjectIdAsync(entraObjectId, ct);

        if (user == null)
        {
            user = new User
            {
                EntraObjectId = entraObjectId,
                Email = email,
                Name = string.IsNullOrWhiteSpace(name) ? email : name,
            };

            await _repo.AddAsync(user, ct);
        }
        else
        {
            // Atualiza dados “mutáveis”
            var changed = false;

            if (!string.IsNullOrWhiteSpace(email) && !string.Equals(user.Email, email, StringComparison.OrdinalIgnoreCase))
            {
                user.Email = email;
                changed = true;
            }

            if (!string.IsNullOrWhiteSpace(name) && user.Name != name)
            {
                user.Name = name;
                changed = true;
            }

            if (changed)
            {
                user.UpdatedAtUtc = DateTime.UtcNow;
            }
        }

        // sempre registra login
        await _repo.AddLoginHistoryAsync(new UserLoginHistory
        {
            UserId = user.Id,
            LoginAtUtc = DateTime.UtcNow,
            Ip = ip,
            UserAgent = userAgent
        }, ct);

        await _repo.SaveChangesAsync(ct);

        return new EntraLoginResponse(user.Id, user.EntraObjectId, user.Name, user.Email, user.CreatedAtUtc);
    }
}
