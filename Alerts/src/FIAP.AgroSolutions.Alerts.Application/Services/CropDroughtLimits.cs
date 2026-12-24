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
    /// <summary>As culturas da tabela, com o nome para exibição.</summary>
    public static IReadOnlyList<(string Name, decimal LimitPercent)> Crops { get; } =
    [
        ("Soja", 50m),            // p 0,50
        ("Milho", 45m),           // p 0,55 (milho para grão)
        ("Algodão", 35m),         // p 0,65
        ("Café", 60m),            // p 0,40
        ("Feijão", 55m),          // p 0,45 (feijão seco)
        ("Cana-de-açúcar", 35m),  // p 0,65
        ("Milheto", 45m),         // p 0,55
        ("Pastagem", 40m)         // p 0,60 (pastagem sob pastejo)
    ];

    // Outros nomes aceitos para uma cultura da tabela.
    private static readonly (string Alias, string Name)[] Aliases =
    [
        ("cana", "Cana-de-açúcar"),
        ("pasto", "Pastagem")
    ];

    // Chaves sem acento e em minúsculas, como Normalize devolve.
    private static readonly Dictionary<string, decimal> Limits = Crops
        .Select(c => (Key: Normalize(c.Name), c.LimitPercent))
        .Concat(Aliases.Select(a => (Key: a.Alias, Crops.Single(c => c.Name == a.Name).LimitPercent)))
        .ToDictionary(e => e.Key, e => e.LimitPercent, StringComparer.Ordinal);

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
