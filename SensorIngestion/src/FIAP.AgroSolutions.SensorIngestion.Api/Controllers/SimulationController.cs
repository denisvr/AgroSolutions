using FIAP.AgroSolutions.SensorIngestion.Application;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.ComponentModel.DataAnnotations;

namespace FIAP.AgroSolutions.SensorIngestion.Api.Controllers;

/// <summary>
/// Controller utilitário para simulação de leituras de sensores.
///
/// Usado principalmente para testes e demonstrações (hackathon),
/// permitindo gerar dados artificiais que disparam alertas específicos.
/// </summary>
[ApiController]
[Route("api/simulate")]
[Authorize]
[OwnedField]
public class SimulationController : ControllerBase
{
    private readonly SensorSimulatorService _sim;

    private readonly ILogger<SimulationController> _logger;

    public SimulationController(SensorSimulatorService sim, ILogger<SimulationController> logger)
    {
        _sim = sim;
        _logger = logger;
    }

    /// <summary>
    /// Gera um conjunto de leituras simuladas para um campo agrícola.
    ///
    /// As leituras são distribuídas no tempo e publicadas como se
    /// viessem de sensores reais.
    /// </summary>
    /// <param name="fieldId">
    /// Identificador do campo (talhão) que receberá as leituras simuladas.
    /// </param>
    /// <param name="count">
    /// Quantidade total de leituras a serem geradas.
    /// Exemplo: 50 leituras.
    /// </param>
    /// <param name="stepSeconds">
    /// Intervalo, em segundos, entre uma leitura e outra.
    /// Exemplo: 60 = uma leitura por minuto.
    /// </param>
    /// <param name="scenario">
    /// Cenário climático a ser simulado.
    ///
    /// Exemplos:
    /// - normal       → condições médias
    /// - drought      → seca prolongada (baixa umidade, pouca chuva)
    /// - heat         → calor contínuo
    /// - heavyrain    → eventos de chuva intensa
    /// - norain       → ausência de chuva por longo período
    /// - disease      → condições favoráveis a pragas/doenças
    /// </param>
    /// <param name="onlyIfEmpty">
    /// Só simula se o talhão não tem leituras, sem apagar nada. Se já tem, responde 409.
    /// </param>
    /// <returns>
    /// Retorna HTTP 202 (Accepted) indicando que a simulação foi iniciada.
    /// </returns>
    [HttpPost("burst")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> Burst(
        [FromQuery, NotEmpty] Guid fieldId,
        [FromQuery, Range(1, 2000)] int count = 50,
        [FromQuery, Range(1, 86400)] int stepSeconds = 60,
        [FromQuery] string scenario = "normal",
        [FromQuery] bool onlyIfEmpty = false,
        CancellationToken ct = default)
    {
        // Gera leituras simuladas e publica como se fossem reais
        if (!await _sim.GenerateBurstAsync(fieldId, count, TimeSpan.FromSeconds(stepSeconds), scenario, onlyIfEmpty, ct))
        {
            return Problem(statusCode: StatusCodes.Status409Conflict,
                detail: "O talhão já tem leituras. Nada foi alterado.");
        }

        return Accepted(new
        {
            fieldId,
            count,
            stepSeconds,
            scenario
        });
    }

    [HttpPost("weather-history")]
    [ProducesResponseType(StatusCodes.Status202Accepted)]
    public async Task<IActionResult> WeatherHistory(
        [FromQuery, NotEmpty] Guid fieldId,
        [FromQuery, Range(-90d, 90d)] decimal latitude,
        [FromQuery, Range(-180d, 180d)] decimal longitude,
        [FromQuery, Range(1, 60)] int days = 30,
        [FromQuery, Range(10, 180)] int stepMinutes = 60,
        CancellationToken ct = default)
    {
        try
        {
            await _sim.GenerateWeatherHistoryAsync(fieldId, latitude, longitude, days, TimeSpan.FromMinutes(stepMinutes), ct);
        }
        // Erro HTTP, rede, timeout ou resposta inútil do provedor. Cancelamento pelo chamador não entra aqui.
        catch (Exception ex) when (ex is HttpRequestException or WeatherProviderException
            || ex is TaskCanceledException && !ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "O Open-Meteo não respondeu.");
            return Problem(statusCode: StatusCodes.Status503ServiceUnavailable,
                detail: "O serviço de previsão do tempo não respondeu.");
        }

        return Accepted(new { fieldId, latitude, longitude, days, stepMinutes });
    }
}