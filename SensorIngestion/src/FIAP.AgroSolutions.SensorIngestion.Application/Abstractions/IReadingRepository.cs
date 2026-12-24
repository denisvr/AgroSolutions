using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;

namespace FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;

public interface IReadingRepository
{
    Task AddAsync(SensorReading reading, CancellationToken ct);

    /// <summary>A leitura já gravada do mesmo talhão, no mesmo instante e com os mesmos três valores.</summary>
    Task<SensorReading?> FindSameAsync(SensorReading reading, CancellationToken ct);

    Task<List<SensorReading>> GetByFieldAsync(Guid fieldId, DateTime? fromUtc, DateTime? toUtc, int take, CancellationToken ct);

    /// <summary>Marca as leituras do talhão para exclusão no próximo commit.</summary>
    Task DeleteByFieldAsync(Guid fieldId, CancellationToken ct);
}