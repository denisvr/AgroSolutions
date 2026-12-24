using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Domain.Entities;
using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;

namespace FIAP.AgroSolutions.SensorIngestion.Application.Services;

/// <summary>Cria, consulta, apaga e confere as chaves dos sensores. A chave nunca vai para o log.</summary>
public class SensorKeyService(ISensorKeyRepository keys, IUnitOfWork uow)
{
    private static readonly TimeSpan LastUseResolution = TimeSpan.FromMinutes(1);

    public async Task<SensorKeyStatusResponse> GetAsync(Guid fieldId, CancellationToken ct)
    {
        var key = await keys.FindByFieldAsync(fieldId, ct);
        return new(key is not null, key?.CreatedAtUtc, key?.LastUsedAtUtc);
    }

    /// <summary>Cria a chave do talhão, no lugar da anterior se houver. É a única vez que ela aparece.</summary>
    public async Task<CreatedSensorKeyResponse> CreateAsync(Guid fieldId, CancellationToken ct)
    {
        var secret = "agro_" + Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));

        var key = await keys.FindByFieldAsync(fieldId, ct);
        if (key is null)
        {
            key = new SensorKey { FieldId = fieldId };
            keys.Add(key);
        }

        key.KeyHash = Hash(secret);
        key.CreatedAtUtc = DateTime.UtcNow;
        key.LastUsedAtUtc = null;
        await uow.SaveChangesAsync(ct);

        return new(secret, key.CreatedAtUtc);
    }

    public async Task DeleteAsync(Guid fieldId, CancellationToken ct)
    {
        if (await keys.FindByFieldAsync(fieldId, ct) is { } key)
        {
            keys.Remove(key);
            await uow.SaveChangesAsync(ct);
        }
    }

    /// <returns>O talhão da chave, ou nulo se ela não vale.</returns>
    public async Task<Guid?> FindFieldAsync(string secret, CancellationToken ct) =>
        (await keys.FindActiveByHashAsync(Hash(secret), ct))?.FieldId;

    /// <summary>Anota que a chave foi usada agora, no máximo uma vez por minuto.</summary>
    public Task MarkUsedAsync(Guid fieldId, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        return keys.TouchAsync(fieldId, now, now - LastUseResolution, ct);
    }

    // A chave tem 256 bits aleatórios: não há como adivinhar por tentativas nem por dicionário,
    // então um SHA-256 basta, sem salt nem hash lento como os de senha.
    private static byte[] Hash(string secret) => SHA256.HashData(Encoding.UTF8.GetBytes(secret));
}
