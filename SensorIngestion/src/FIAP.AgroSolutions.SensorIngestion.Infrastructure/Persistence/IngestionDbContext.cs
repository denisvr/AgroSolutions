using FIAP.AgroSolutions.Messaging.Fields;
using FIAP.AgroSolutions.Messaging.Outbox;
using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;

public class IngestionDbContext : DbContext, IUnitOfWork
{
    public IngestionDbContext(DbContextOptions<IngestionDbContext> options) : base(options)
    {
    }

    public DbSet<SensorReading> SensorReadings => Set<SensorReading>();
    public DbSet<OutboxMessage> OutboxMessages => Set<OutboxMessage>();
    public DbSet<KnownField> KnownFields => Set<KnownField>();
    public DbSet<SensorKey> SensorKeys => Set<SensorKey>();

    public Task<int> SaveChangesAsync(CancellationToken ct)
    {
        return base.SaveChangesAsync(ct);
    }

    public void DiscardChanges() => ChangeTracker.Clear();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<SensorReading>(b =>
        {
            b.ToTable("SensorReadings");
            b.HasKey(x => x.Id);
            b.Property(x => x.FieldId).IsRequired();
            b.Property(x => x.SoilMoisturePercent).HasColumnType("decimal(5,2)");
            b.Property(x => x.TemperatureC).HasColumnType("decimal(6,2)");
            b.Property(x => x.RainMm).HasColumnType("decimal(8,2)");
            b.Property(x => x.MeasuredAtUtc).IsRequired();
            b.Property(x => x.ReceivedAtUtc).IsRequired();

            // Uma leitura repetida não entra duas vezes, mesmo com envios em paralelo.
            b.HasIndex(x => new { x.FieldId, x.MeasuredAtUtc, x.SoilMoisturePercent, x.TemperatureC, x.RainMm })
                .IsUnique();
        });

        modelBuilder.Entity<SensorKey>(b =>
        {
            b.ToTable("SensorKeys");
            b.HasKey(x => x.FieldId);
            b.Property(x => x.FieldId).ValueGeneratedNever();
            b.Property(x => x.KeyHash).HasMaxLength(32).IsRequired();
            b.HasIndex(x => x.KeyHash).IsUnique();
        });

        OutboxMessage.Configure(modelBuilder);
        KnownField.Configure(modelBuilder);
    }
}