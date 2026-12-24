namespace FIAP.AgroSolutions.SensorIngestion.Application.DTOs;

public sealed class OpenMeteoArchiveResponse
{
    public Hourly? Hourly { get; set; }
}

public sealed class Hourly
{
    public string[]? Time { get; set; }
    public decimal?[]? Temperature_2m { get; set; }
    public decimal?[]? Precipitation { get; set; }
}