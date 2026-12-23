using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.Messaging.Fields;

/// <summary>Published by Farm when a field is created or deleted.</summary>
public sealed record FieldChanged(Guid FieldId, Guid OwnerUserId, bool Deleted);

/// <summary>
/// The copy of a field kept by the services that receive its readings. Farm owns the original.
/// A deleted field stays marked, so an old event that arrives late cannot bring it back.
/// </summary>
public class KnownField
{
    public Guid FieldId { get; set; }
    public Guid OwnerUserId { get; set; }
    public bool Deleted { get; set; }

    public static void Configure(ModelBuilder modelBuilder) => modelBuilder.Entity<KnownField>(b =>
    {
        b.ToTable("KnownFields");
        b.HasKey(x => x.FieldId);
        b.Property(x => x.FieldId).ValueGeneratedNever();
    });
}

/// <summary>Gives the same result whatever the order of the events and however often they repeat.</summary>
public sealed class FieldChangedHandler<TDbContext>(TDbContext db) : IMessageHandler<FieldChanged>
    where TDbContext : DbContext
{
    public async Task HandleAsync(FieldChanged message, CancellationToken ct)
    {
        var field = await db.Set<KnownField>().FindAsync([message.FieldId], ct);
        if (field is null)
        {
            field = new KnownField { FieldId = message.FieldId, OwnerUserId = message.OwnerUserId };
            db.Add(field);
        }

        field.Deleted |= message.Deleted;
        await db.SaveChangesAsync(ct);
    }
}

public interface IKnownFields
{
    /// <returns>False also when the field does not exist or was deleted.</returns>
    Task<bool> IsOwnedByAsync(Guid fieldId, Guid userId, CancellationToken ct);
}

public sealed class KnownFields<TDbContext>(TDbContext db) : IKnownFields
    where TDbContext : DbContext
{
    public Task<bool> IsOwnedByAsync(Guid fieldId, Guid userId, CancellationToken ct) =>
        db.Set<KnownField>().AnyAsync(x => x.FieldId == fieldId && x.OwnerUserId == userId && !x.Deleted, ct);
}
