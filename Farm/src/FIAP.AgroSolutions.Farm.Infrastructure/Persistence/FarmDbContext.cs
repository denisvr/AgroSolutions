using FIAP.AgroSolutions.Farm.Domain.Entities;
using FIAP.AgroSolutions.Messaging.Fields;
using FIAP.AgroSolutions.Messaging.Outbox;
using Microsoft.EntityFrameworkCore;
using System.Text.Json;

namespace FIAP.AgroSolutions.Farm.Infrastructure.Persistence;

public class FarmDbContext : DbContext
{
    public FarmDbContext(DbContextOptions<FarmDbContext> options) : base(options)
    {
    }

    public DbSet<Domain.Entities.Farm> Farms => Set<Domain.Entities.Farm>();
    public DbSet<Field> Fields => Set<Field>();

    public DbSet<OutboxMessage> OutboxMessages => Set<OutboxMessage>();

    /// <summary>
    /// Todo talhão criado, excluído ou com a cultura alterada gera um evento na mesma gravação,
    /// para que os outros serviços saibam quais talhões existem, de quem são e o que plantam.
    /// </summary>
    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        var changes = ChangeTracker.Entries<Field>()
            .Where(e => e.State is EntityState.Added or EntityState.Deleted
                || (e.State == EntityState.Modified && e.Property(x => x.Crop).IsModified))
            .Select(e => new FieldChanged(e.Entity.Id, e.Entity.OwnerUserId, Deleted: e.State == EntityState.Deleted, e.Entity.Crop))
            .ToList();

        OutboxMessages.AddRange(changes.Select(change => new OutboxMessage
        {
            Type = nameof(FieldChanged),
            Payload = JsonSerializer.Serialize(change, JsonSerializerOptions.Web)
        }));

        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        OutboxMessage.Configure(modelBuilder);

        modelBuilder.Entity<Domain.Entities.Farm>(b =>
        {
            b.ToTable("Farms");
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).ValueGeneratedNever();
            b.Property(x => x.OwnerUserId).IsRequired();
            b.Property(x => x.Name).IsRequired().HasMaxLength(120);
            b.Property(x => x.LocationDescription).HasMaxLength(250);
            b.Property(x => x.CreatedAtUtc).IsRequired();
            b.Property(x => x.Latitude).HasPrecision(9, 6);
            b.Property(x => x.Longitude).HasPrecision(9, 6);
            b.HasMany(x => x.Fields)
             .WithOne(x => x.Farm!)
             .HasForeignKey(x => x.FarmId)
             .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Field>(b =>
        {
            b.ToTable("Fields");
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).ValueGeneratedNever();
            b.Property(x => x.OwnerUserId).IsRequired();
            b.Property(x => x.FarmId).IsRequired();
            b.Property(x => x.Name).IsRequired().HasMaxLength(120);
            b.Property(x => x.Crop).IsRequired().HasMaxLength(80);
            b.Property(x => x.BoundaryDescription).HasMaxLength(500);
            b.Property(x => x.CreatedAtUtc).IsRequired();
            b.Property(x => x.Latitude).HasPrecision(9, 6);
            b.Property(x => x.Longitude).HasPrecision(9, 6);
            b.HasIndex(x => new { x.OwnerUserId, x.FarmId });
        });
    }
}