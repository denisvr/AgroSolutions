using FIAP.AgroSolutions.Alerts.Domain.Entities;
using FIAP.AgroSolutions.Alerts.Domain.Enums;
using System.Globalization;

namespace FIAP.AgroSolutions.Alerts.Application.Services;

/// <summary>
/// Limite de seca por cultura, em % da água disponível (100 = capacidade de campo, 0 = ponto de murcha).
///
/// Fonte: FAO Irrigation and Drainage Paper 56, capítulo 8, Tabela 22
/// (https://www.fao.org/4/x0490e/x0490e0e.htm). p é a fração da água disponível que a cultura consome
/// antes de sofrer estresse (para ETc de cerca de 5 mm/dia): limite = (1 - p) * 100.
/// </summary>
public static class CropDroughtLimits
{
    // Chaves sem acento e em minúsculas, como Normalize devolve.
    private static readonly Dictionary<string, decimal> Limits = new(StringComparer.Ordinal)
    {
        ["soja"] = 50m,            // p 0,50
        ["milho"] = 45m,           // p 0,55 (milho para grão)
        ["algodao"] = 35m,         // p 0,65
        ["cafe"] = 60m,            // p 0,40
        ["feijao"] = 55m,          // p 0,45 (feijão seco)
        ["cana-de-acucar"] = 35m,  // p 0,65
        ["cana"] = 35m,
        ["milheto"] = 45m,         // p 0,55
        ["pastagem"] = 40m,        // p 0,60 (pastagem sob pastejo)
        ["pasto"] = 40m
    };

    /// <returns>Nulo para uma cultura fora da tabela.</returns>
    public static decimal? For(string? crop) =>
        crop is not null && Limits.TryGetValue(Normalize(crop), out var limit) ? limit : null;

    /// <summary>Limite usado pela regra: o da cultura nas regras de seca, senão o da própria regra.</summary>
    public static decimal LimitFor(AlertRule rule, string? crop) =>
        (rule.Type == AlertType.Drought ? For(crop) : null) ?? rule.ThresholdValue;

    // Sem string.Normalize, que depende da globalização (ICU). Também aceita acentos decompostos.
    private static string Normalize(string crop) =>
        string.Concat(crop.Trim().ToLowerInvariant()
            .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
            .Select(c => c switch
            {
                'á' or 'à' or 'â' or 'ã' => 'a',
                'é' or 'ê' => 'e',
                'í' => 'i',
                'ó' or 'ô' or 'õ' => 'o',
                'ú' or 'ü' => 'u',
                'ç' => 'c',
                _ => c
            }));
}
