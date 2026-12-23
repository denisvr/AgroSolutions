using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.Messaging.Outbox;

/// <summary>An event saved in the same commit as the change it describes, to be published later.</summary>
public class OutboxMessage
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string Type { get; set; } = string.Empty;
    public string Payload { get; set; } = string.Empty;
    public DateTime OccurredAtUtc { get; set; } = DateTime.UtcNow;

    public DateTime? ProcessedAtUtc { get; set; }
    public int AttemptCount { get; set; }
    public string? LastError { get; set; }

    public static void Configure(ModelBuilder modelBuilder) => modelBuilder.Entity<OutboxMessage>(b =>
    {
        b.ToTable("OutboxMessages");
        b.HasKey(x => x.Id);
        b.Property(x => x.Type).IsRequired().HasMaxLength(128);
        b.Property(x => x.Payload).IsRequired();
        b.Property(x => x.OccurredAtUtc).IsRequired();
        b.Property(x => x.ProcessedAtUtc);
        b.Property(x => x.AttemptCount).HasDefaultValue(0);
        b.Property(x => x.LastError).HasMaxLength(1000);

        b.HasIndex(x => x.ProcessedAtUtc);
        b.HasIndex(x => x.OccurredAtUtc);
    });
}
