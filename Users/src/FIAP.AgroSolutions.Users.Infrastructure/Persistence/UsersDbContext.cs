using FIAP.AgroSolutions.Users.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.Users.Infrastructure.Persistence;

public class UsersDbContext : DbContext
{
    public UsersDbContext(DbContextOptions<UsersDbContext> options) : base(options) { }

    public DbSet<User> Users => Set<User>();
    public DbSet<UserLoginHistory> UserLoginHistory => Set<UserLoginHistory>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>(e =>
        {
            e.ToTable("Users");
            e.HasKey(x => x.Id);

            e.Property(x => x.EntraObjectId).HasMaxLength(64).IsRequired();
            e.HasIndex(x => x.EntraObjectId).IsUnique();

            e.Property(x => x.Name).HasMaxLength(200).IsRequired();
            e.Property(x => x.Email).HasMaxLength(200).IsRequired();
        });

        modelBuilder.Entity<UserLoginHistory>(e =>
        {
            e.ToTable("UserLoginHistory");
            e.HasKey(x => x.Id);

            e.Property(x => x.LoginAtUtc).IsRequired();
            e.Property(x => x.Ip).HasMaxLength(64);
            e.Property(x => x.UserAgent).HasMaxLength(512);

            e.HasIndex(x => x.UserId);
            e.HasIndex(x => x.LoginAtUtc);

            e.HasOne(x => x.User)
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }

}
