namespace FIAP.AgroSolutions.SensorIngestion.Application;

/// <summary>O Open-Meteo respondeu, mas com algo que não dá para usar.</summary>
public sealed class WeatherProviderException(string message, Exception? inner = null) : Exception(message, inner);
