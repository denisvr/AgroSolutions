using FIAP.AgroSolutions.Farm.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace FIAP.AgroSolutions.Farm.Infrastructure.Persistence.Seed;

public static class SeedData
{
    // ===== Usuários (Produtores) =====
    // Os mesmos usuários do login de desenvolvimento (ver docs/running-locally.md).
    public static readonly Guid Ana = Guid.Parse("11111111-1111-4111-8111-111111111111");

    public static readonly Guid Bruno = Guid.Parse("22222222-2222-4222-8222-222222222222");

    public static async Task EnsureSeededAsync(FarmDbContext db, CancellationToken ct = default)
    {
        if (await db.Farms.AsNoTracking().AnyAsync(ct))
        {
            return;
        }

        var now = DateTime.UtcNow;

        // ===== Farms =====
        var farm1 = new Domain.Entities.Farm
        {
            Id = Guid.Parse("4f8c6e21-4a5c-4f9a-8e4b-2d7e91c44a01"),
            OwnerUserId = Ana,
            Name = "Fazenda Santa Clara",
            LocationDescription = "Sorriso - MT (região do médio norte)",
            Latitude = -12.542000m,
            Longitude = -55.636000m,
            CreatedAtUtc = now.AddDays(-60)
        };

        var farm2 = new Domain.Entities.Farm
        {
            Id = Guid.Parse("7a2c8e1b-3f6a-4b9e-8d2f-91c44a5e2b02"),
            OwnerUserId = Ana,
            Name = "Sítio Boa Esperança",
            LocationDescription = "Rio Verde - GO (entorno da BR-060)",
            Latitude = -17.742000m,
            Longitude = -50.819000m,
            CreatedAtUtc = now.AddDays(-25)
        };

        var farm3 = new Domain.Entities.Farm
        {
            Id = Guid.Parse("9d4a5c6e-2b1f-4e8a-91c4-4a5e2b7d3c03"),
            OwnerUserId = Bruno,
            Name = "Fazenda Horizonte",
            LocationDescription = "Rondonópolis - MT (região sul)",
            Latitude = -16.367000m,
            Longitude = -54.637000m,
            CreatedAtUtc = now.AddDays(-90)
        };

        var farm4 = new Domain.Entities.Farm
        {
            Id = Guid.Parse("2c6a3e91-4a5e-4b8b-9d2c-7e1b3f6a4c04"),
            OwnerUserId = Bruno,
            Name = "Estância Bela Vista",
            LocationDescription = "Uberaba - MG (Triângulo Mineiro)",
            Latitude = -19.847000m,
            Longitude = -48.013000m,
            CreatedAtUtc = now.AddDays(-120)
        };

        await db.Farms.AddRangeAsync(new[] { farm1, farm2, farm3, farm4 }, ct);

        // ===== Fields (Talhões) =====
        var fields = new List<Field>
        {
            // Fazenda Santa Clara (Ana)
            new Field
            {
                Id = Guid.Parse("e1a2b3c4-1111-4a6b-8c9d-01a2b3c4d101"),
                FarmId = farm1.Id,
                OwnerUserId = Ana,
                Name = "Talhão 01 - Soja",
                Crop = "Soja",
                BoundaryDescription = "Área plana, boa retenção de umidade",
                Latitude = -12.532000m,
                Longitude = -55.636000m,
                CreatedAtUtc = now.AddDays(-55)
            },
            new Field
            {
                Id = Guid.Parse("e1a2b3c4-2222-4a6b-8c9d-01a2b3c4d102"),
                FarmId = farm1.Id,
                OwnerUserId = Ana,
                Name = "Talhão 02 - Milho",
                Crop = "Milho",
                BoundaryDescription = "Área próxima a córrego, solo argiloso",
                Latitude = -12.547000m,
                Longitude = -55.645000m,
                CreatedAtUtc = now.AddDays(-54)
            },
            new Field
            {
                Id = Guid.Parse("e1a2b3c4-3333-4a6b-8c9d-01a2b3c4d103"),
                FarmId = farm1.Id,
                OwnerUserId = Ana,
                Name = "Talhão 03 - Algodão",
                Crop = "Algodão",
                BoundaryDescription = "Histórico de incidência de pragas",
                Latitude = -12.547000m,
                Longitude = -55.627000m,
                CreatedAtUtc = now.AddDays(-53)
            },

            // Sítio Boa Esperança (Ana)
            new Field
            {
                Id = Guid.Parse("e1a2b3c4-4444-4a6b-8c9d-01a2b3c4d201"),
                FarmId = farm2.Id,
                OwnerUserId = Ana,
                Name = "Talhão A - Café",
                Crop = "Café",
                BoundaryDescription = "Região sombreada, declive leve",
                Latitude = -17.736000m,
                Longitude = -50.826000m,
                CreatedAtUtc = now.AddDays(-22)
            },
            new Field
            {
                Id = Guid.Parse("e1a2b3c4-5555-4a6b-8c9d-01a2b3c4d202"),
                FarmId = farm2.Id,
                OwnerUserId = Ana,
                Name = "Talhão B - Feijão",
                Crop = "Feijão",
                BoundaryDescription = "Área irrigada por aspersão",
                Latitude = -17.748000m,
                Longitude = -50.812000m,
                CreatedAtUtc = now.AddDays(-21)
            },

            // Fazenda Horizonte (Bruno)
            new Field
            {
                Id = Guid.Parse("e1a2b3c4-6666-4a6b-8c9d-01a2b3c4d301"),
                FarmId = farm3.Id,
                OwnerUserId = Bruno,
                Name = "Talhão 01 - Soja",
                Crop = "Soja",
                BoundaryDescription = "Solo arenoso, drenagem rápida",
                Latitude = -16.361000m,
                Longitude = -54.644000m,
                CreatedAtUtc = now.AddDays(-88)
            },
            new Field
            {
                Id = Guid.Parse("e1a2b3c4-7777-4a6b-8c9d-01a2b3c4d302"),
                FarmId = farm3.Id,
                OwnerUserId = Bruno,
                Name = "Talhão 02 - Milheto",
                Crop = "Milheto",
                BoundaryDescription = "Cobertura vegetal no período seco",
                Latitude = -16.373000m,
                Longitude = -54.630000m,
                CreatedAtUtc = now.AddDays(-87)
            },

            // Estância Bela Vista (Bruno)
            new Field
            {
                Id = Guid.Parse("e1a2b3c4-8888-4a6b-8c9d-01a2b3c4d401"),
                FarmId = farm4.Id,
                OwnerUserId = Bruno,
                Name = "Talhão Norte - Cana",
                Crop = "Cana-de-açúcar",
                BoundaryDescription = "Área com leve inclinação",
                Latitude = -19.841000m,
                Longitude = -48.020000m,
                CreatedAtUtc = now.AddDays(-118)
            },
            new Field
            {
                Id = Guid.Parse("e1a2b3c4-9999-4a6b-8c9d-01a2b3c4d402"),
                FarmId = farm4.Id,
                OwnerUserId = Bruno,
                Name = "Talhão Sul - Pastagem",
                Crop = "Pastagem",
                BoundaryDescription = "Rotação com gado",
                Latitude = -19.853000m,
                Longitude = -48.006000m,
                CreatedAtUtc = now.AddDays(-117)
            }
        };

        await db.Fields.AddRangeAsync(fields, ct);
        await db.SaveChangesAsync(ct);
    }
}