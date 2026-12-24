using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using System.Globalization;

namespace FIAP.AgroSolutions.SensorIngestion.Application.Services;

/// <summary>
/// Simulador de sensores.
///
/// Responsabilidade:
/// - Gerar leituras falsas (fake) de sensores para um Field.
/// - Criar histórico no tempo (leituras no passado).
/// - Cada simulação recomeça o talhão, para os cenários não se misturarem.
/// - Permitir testar alertas sem sensores reais.
///
/// Exemplo mental:
/// "Finja que um sensor mediu dados a cada 1 minuto,
/// durante 50 minutos, seguindo um cenário específico
/// (seca, calor, chuva forte, etc)."
/// </summary>
public class SensorSimulatorService
{
    private readonly ReadingService _readings;
    private readonly IWeatherHistoryClient _weather;

    // Gerador de números aleatórios compartilhado (mais eficiente)
    private static readonly Random _rng = Random.Shared;

    public SensorSimulatorService(ReadingService readings, IWeatherHistoryClient weather)
    {
        _readings = readings;
        _weather = weather;
    }

    /// <summary>
    /// Gera várias leituras em sequência (burst), simulando histórico.
    ///
    /// Parâmetros importantes:
    /// - fieldId: talhão onde o sensor está instalado
    /// - count: quantas leituras gerar
    /// - step: intervalo entre leituras (ex: 1 minuto)
    /// - scenario: tipo de cenário climático ("drought", "heat", etc)
    /// - onlyIfEmpty: só simula um talhão sem leituras, e nunca apaga
    /// </summary>
    /// <returns>Falso quando onlyIfEmpty e o talhão já tem leituras: nada foi feito.</returns>
    public async Task<bool> GenerateBurstAsync(Guid fieldId, int count, TimeSpan step, string scenario, bool onlyIfEmpty, CancellationToken ct)
    {
        // Normaliza o cenário para evitar erro por maiúscula/espaço
        scenario = (scenario ?? "normal").Trim().ToLowerInvariant();

        // Com onlyIfEmpty não há limpeza: uma leitura que chegue durante a simulação também fica.
        if (!onlyIfEmpty)
        {
            await _readings.ClearFieldAsync(fieldId, ct);
        }
        else if ((await _readings.GetByFieldAsync(fieldId, null, null, 1, ct)).Count > 0)
        {
            return false;
        }

        // 👉 Criamos leituras NO PASSADO, com a última medida agora
        // Ex: 50 leituras * 1 minuto = começamos 49 minutos atrás
        var start = DateTime.UtcNow - TimeSpan.FromTicks(step.Ticks * (count - 1));

        // Valores base usados como "ponto médio" para gerar variação
        decimal baseMoisture = scenario switch
        {
            "drought" => 28m,
            "waterlogging" => 85m,
            // Acima do maior limite de seca por cultura (café, 60%) e abaixo do risco de doença (70%).
            _ => 65m
        };

        decimal baseTemp = scenario switch
        {
            "heat" => 36m,
            "cold" => 4m,
            _ => 26m
        };

        var stormEvery = Math.Max(1, TimeSpan.FromDays(3).Ticks / step.Ticks);

        for (int i = 0; i < count; i++)
        {
            // Cada leitura acontece um pouco depois da anterior
            var measuredAt = start + TimeSpan.FromTicks(step.Ticks * i);

            // Gera os valores conforme o cenário escolhido
            var (m, t, r) = scenario switch
            {
                // SECA:
                // - Umidade sempre baixa (< 30), abaixo do limite de qualquer cultura
                // - Sem chuva
                "drought" => (
                    Clamp(baseMoisture + Noise(-2, 2), 5, 29.5m),
                    Clamp(baseTemp + Noise(-1, 1), 20, 40),
                    0m
                ),

                // ENCHARCAMENTO:
                // - Umidade sempre alta (> 80)
                "waterlogging" => (
                    Clamp(baseMoisture + Noise(-2, 2), 75, 95),
                    Clamp(baseTemp + Noise(-1, 1), 20, 35),
                    Clamp(Noise(0, 3), 0, 10)
                ),

                // CALOR CONTÍNUO:
                // - Temperatura sempre >= 35
                "heat" => (
                    Clamp(baseMoisture + Noise(-2, 2), 40, 70),
                    Clamp(baseTemp + Noise(-0.5m, 1.5m), 34, 40),
                    Clamp(Noise(0, 2), 0, 5)
                ),

                // CHUVA FORTE:
                // - Uma tempestade (>= 55mm) a cada 3 dias, a última agora, para o alerta estar aberto
                "heavyrain" => (
                    Clamp(baseMoisture + Noise(-2, 2), 50, 90),
                    Clamp(baseTemp + Noise(-1, 1), 20, 35),
                    (count - 1 - i) % stormEvery == 0
                        ? 55m + Noise(0, 20)
                        : Clamp(Noise(0m, 0.5m), 0m, 0.5m)
                ),

                // RISCO DE DOENÇA:
                // - Umidade sempre alta
                // - Temperatura sempre entre 20 e 32
                "disease" => (
                   Clamp(80m + Noise(-3m, 3m), 70.1m, 95m),
                   Clamp(26m + Noise(-2m, 2m), 20m, 32m),
                   Clamp(Noise(0m, 2m), 0m, 5m)
                ),

                // SEM CHUVA:
                // - Nenhuma chuva ao longo do tempo
                "norain" => (
                   Clamp(baseMoisture + Noise(-3m, 3m), 40m, 70m),
                   Clamp(26m + Noise(-2m, 2m), 20m, 35m),
                   0m
                ),

                // 🌱 NORMAL:
                // - Valores saudáveis para qualquer cultura, sem forçar alertas
                _ => (
                    Clamp(baseMoisture + Noise(-4, 4), 20, 90),
                    Clamp(baseTemp + Noise(-3, 3), 5, 40),
                    Clamp(Noise(0m, 0.5m), 0m, 0.5m)
                )
            };

            // Envia a leitura como se fosse um sensor real
            var req = new CreateReadingRequest(FieldId: fieldId, SoilMoisturePercent: m, TemperatureC: t, RainMm: r, MeasuredAtUtc: measuredAt);

            await _readings.CreateAsync(req, ct);
        }

        return true;
    }

    public async Task GenerateWeatherHistoryAsync(
    Guid fieldId,
    decimal latitude,
    decimal longitude,
    int days,
    TimeSpan step,
    CancellationToken ct)
    {
        var end = DateOnly.FromDateTime(DateTime.UtcNow.Date);
        var start = end.AddDays(-(days - 1));

        var archive = await _weather.GetArchiveAsync(latitude, longitude, start, end, ct);

        var times = archive.Hourly?.Time ?? Array.Empty<string>();
        var temps = archive.Hourly?.Temperature_2m ?? Array.Empty<decimal?>();
        var precs = archive.Hourly?.Precipitation ?? Array.Empty<decimal?>();

        if (times.Length == 0 || temps.Length != times.Length || precs.Length != times.Length)
        {
            throw new WeatherProviderException("The hourly values are empty or of different sizes.");
        }

        var stepMinutes = (int)step.TotalMinutes;
        if (stepMinutes <= 0)
        {
            stepMinutes = 60;
        }

        var startUtc = DateTime.SpecifyKind(start.ToDateTime(TimeOnly.MinValue), DateTimeKind.Utc);

        var replacements = new List<CreateReadingRequest>();
        var now = DateTime.UtcNow;
        decimal soil = 65m;
        // Chuva das horas puladas pelo intervalo, entregue à próxima leitura.
        decimal skippedRain = 0m;

        for (int i = 0; i < times.Length; i++)
        {
            if (!DateTime.TryParse(
                    times[i],
                    CultureInfo.InvariantCulture,
                    DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal,
                    out var measuredAt))
            {
                throw new WeatherProviderException("The weather history has an unreadable time.");
            }

            measuredAt = DateTime.SpecifyKind(measuredAt, DateTimeKind.Utc);

            var diff = measuredAt - startUtc;
            var diffMinutes = (int)(diff.Ticks / TimeSpan.TicksPerMinute);

            // O arquivo traz o dia de hoje inteiro, inclusive horas que ainda não chegaram.
            if (diffMinutes < 0 || measuredAt > now)
            {
                continue;
            }

            // Uma hora sem valor não vira leitura.
            if (precs[i] is not { } hourRain)
            {
                continue;
            }

            if (diffMinutes % stepMinutes != 0 || temps[i] is not { } temp)
            {
                skippedRain += hourRain;
                continue;
            }

            var rain = skippedRain + hourRain;
            skippedRain = 0m;

            var evap = Math.Max(0.2m, (temp - 18m) * 0.15m);
            soil = Clamp(soil + (rain * 0.8m) - evap, 10m, 95m);

            var readingSoil = Clamp(soil + Noise(-1.5m, 1.5m), 5m, 99m);
            var readingTemp = Clamp(temp + Noise(-0.4m, 0.4m), -5m, 45m);
            var readingRain = Clamp(rain + Noise(-0.1m, 0.1m), 0m, 200m);

            replacements.Add(new CreateReadingRequest(
                fieldId,
                readingSoil,
                readingTemp,
                readingRain,
                measuredAt));
        }

        if (replacements.Count == 0)
        {
            throw new WeatherProviderException("The weather history has no hour that can be used.");
        }

        // Só apaga depois de ter as novas leituras: se o Open-Meteo falhar, nada se perde.
        await _readings.ClearFieldAsync(fieldId, ct);

        foreach (var reading in replacements)
        {
            await _readings.CreateAsync(reading, ct);
        }
    }

    /// <summary>
    /// Gera um valor aleatório entre min e max.
    ///
    /// Exemplo:
    /// Noise(-2, 2) => algo como -1.3, 0.8, 1.9
    /// Usado para dar "imperfeição" de sensor real.
    /// </summary>
    private static decimal Noise(decimal min, decimal max)
    {
        var v = (decimal)_rng.NextDouble(); // 0..1
        return min + (max - min) * v;
    }

    /// <summary>
    /// Garante que o valor fique dentro de um intervalo seguro.
    ///
    /// Exemplo:
    /// Clamp(120, 0, 100) => 100
    /// Clamp(-5, 0, 100)  => 0
    ///
    /// Evita gerar dados impossíveis.
    /// </summary>
    private static decimal Clamp(decimal v, decimal min, decimal max)
        => v < min ? min : (v > max ? max : v);
}