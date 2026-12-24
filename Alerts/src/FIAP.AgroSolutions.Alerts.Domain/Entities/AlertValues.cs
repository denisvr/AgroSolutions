namespace FIAP.AgroSolutions.Alerts.Domain.Entities;

/// <summary>
/// Os números por trás da mensagem de um alerta, para quem monta o texto em outro idioma.
/// </summary>
/// <param name="Limit">Limite usado na decisão.</param>
/// <param name="Measured">Valor que disparou o alerta; nas regras de janela, o total.</param>
/// <param name="Minutes">Duração ou janela da regra; nulo na regra de uma única leitura.</param>
/// <param name="Secondary">Segunda métrica; só na regra de duas métricas, como a faixa abaixo.</param>
/// <param name="Crop">Cultura cujo limite foi aplicado; nulo com o limite geral ou fora da regra de seca.</param>
public record AlertValues(
    decimal Limit,
    decimal Measured,
    int? Minutes,
    decimal? Secondary,
    decimal? SecondaryMin,
    decimal? SecondaryMax,
    string? Crop);
