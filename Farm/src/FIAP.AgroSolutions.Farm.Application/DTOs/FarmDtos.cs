namespace FIAP.AgroSolutions.Farm.Application.DTOs;

public record CreateFarmRequest(string Name, string? LocationDescription, decimal? Latitude, decimal? Longitude);
public record FarmResponse(Guid Id, string Name, string? LocationDescription, decimal? Latitude, decimal? Longitude, DateTime CreatedAtUtc);

public record CreateFieldRequest(string Name, string Crop, string? BoundaryDescription, decimal? Latitude, decimal? Longitude);
public record FieldResponse(Guid Id, Guid FarmId, string Name, string Crop, string? BoundaryDescription, decimal? Latitude, decimal? Longitude, DateTime CreatedAtUtc);

public record FarmWithFieldsResponse(
    Guid Id,
    string Name,
    string? LocationDescription,
    decimal? Latitude,
    decimal? Longitude,
    DateTime CreatedAtUtc,
    List<FieldResponse> Fields);


