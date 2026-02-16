namespace FIAP.AgroSolutions.Farm.Application.DTOs;

public sealed record WeatherForecastResponse(
    string Location,
    double Latitude,
    double Longitude,
    WeatherCurrent Current,
    List<WeatherDaily> Daily
);

public sealed record WeatherCurrent(
    DateTime TimeUtc,
    double TemperatureC,
    double WindSpeedKmh,
    double PrecipitationMm,
    int WeatherCode
);

public sealed record WeatherDaily(
    DateTime DateUtc,
    double TempMaxC,
    double TempMinC,
    double PrecipSumMm,
    int WeatherCodeMax
);
