namespace FIAP.AgroSolutions.SensorIngestion.Domain.Entities;

/// <summary>
/// Identidade dos sensores de um talhão: uma chave por talhão. A chave em si não é guardada,
/// só o seu hash, e por isso ela só pode ser mostrada quando é criada.
/// </summary>
public class SensorKey
{
    public Guid FieldId { get; set; }

    /// <summary>SHA-256 da chave.</summary>
    public byte[] KeyHash { get; set; } = [];

    public DateTime CreatedAtUtc { get; set; }

    /// <summary>Atualizado no máximo uma vez por minuto.</summary>
    public DateTime? LastUsedAtUtc { get; set; }
}
