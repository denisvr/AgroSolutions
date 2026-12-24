namespace FIAP.AgroSolutions.SensorIngestion.Application.DTOs;

public record SensorKeyStatusResponse(bool Exists, DateTime? CreatedAtUtc, DateTime? LastUsedAtUtc);

public record CreatedSensorKeyResponse(string Key, DateTime CreatedAtUtc);
