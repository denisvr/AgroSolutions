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

    public Task<int> SaveChangesAsync(CancellationToken ct)
    {
        return base.SaveChangesAsync(ct);
    }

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

            b.HasIndex(x => new { x.FieldId, x.MeasuredAtUtc });
        });

        OutboxMessage.Configure(modelBuilder);
        KnownField.Configure(modelBuilder);
    }
}