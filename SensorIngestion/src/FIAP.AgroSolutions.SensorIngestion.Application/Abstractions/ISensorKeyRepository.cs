using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;

namespace FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;

public interface ISensorKeyRepository
{
    Task<SensorKey?> FindByFieldAsync(Guid fieldId, CancellationToken ct);

    /// <returns>Nulo também quando o talhão da chave foi excluído.</returns>
    Task<SensorKey?> FindActiveByHashAsync(byte[] keyHash, CancellationToken ct);

    void Add(SensorKey key);

    void Remove(SensorKey key);

    /// <summary>
    /// Grava o último uso na hora, se o anterior for mais antigo que <paramref name="olderThan"/>
    /// e a chave do talhão ainda for a de <paramref name="keyHash"/>.
    /// </summary>
    Task TouchAsync(Guid fieldId, byte[] keyHash, DateTime now, DateTime olderThan, CancellationToken ct);
}
