using System.ComponentModel.DataAnnotations;

namespace FIAP.AgroSolutions.Farm.Application.DTOs;

public record CreateFarmRequest(
    [Required, StringLength(120)] string Name,
    [StringLength(250)] string? LocationDescription,
    [Range(-90d, 90d)] decimal? Latitude,
    [Range(-180d, 180d)] decimal? Longitude);

public record FarmResponse(Guid Id, string Name, string? LocationDescription, decimal? Latitude, decimal? Longitude, DateTime CreatedAtUtc);

public record CreateFieldRequest(
    [Required, StringLength(120)] string Name,
    [Required, StringLength(80)] string Crop,
    [StringLength(500)] string? BoundaryDescription,
    [Range(-90d, 90d)] decimal? Latitude,
    [Range(-180d, 180d)] decimal? Longitude);

public record FieldResponse(Guid Id, Guid FarmId, string Name, string Crop, string? BoundaryDescription, decimal? Latitude, decimal? Longitude, DateTime CreatedAtUtc);
public record FarmWithFieldsResponse(Guid Id, string Name, string? LocationDescription, decimal? Latitude, decimal? Longitude, DateTime CreatedAtUtc, List<FieldResponse> Fields);