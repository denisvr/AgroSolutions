using FIAP.AgroSolutions.Farm.Application.DTOs;

namespace FIAP.AgroSolutions.Farm.Application.Abstractions;

public interface IFarmService
{
    Task<List<FarmWithFieldsResponse>> GetAllFarmsWithFieldsAsync(Guid userId, CancellationToken ct);

    Task<FarmResponse> CreateFarmAsync(Guid userId, CreateFarmRequest req, CancellationToken ct);

    Task<List<FarmResponse>> GetFarmsAsync(Guid userId, CancellationToken ct);

    /// <returns>The new field, or null when the user has no such farm.</returns>
    Task<FieldResponse?> CreateFieldAsync(Guid userId, Guid farmId, CreateFieldRequest req, CancellationToken ct);

    Task<List<FieldResponse>> GetFieldsAsync(Guid userId, Guid? farmId, CancellationToken ct);

    Task<FieldResponse?> GetFieldByIdAsync(Guid userId, Guid fieldId, CancellationToken ct);

    Task<FarmResponse?> GetFarmByIdAsync(Guid userId, Guid farmId, CancellationToken ct);

    Task<FarmResponse?> UpdateFarmAsync(Guid userId, Guid farmId, CreateFarmRequest req, CancellationToken ct);

    Task<bool> DeleteFarmAsync(Guid userId, Guid farmId, CancellationToken ct);

    Task<FieldResponse?> UpdateFieldAsync(Guid userId, Guid fieldId, CreateFieldRequest req, CancellationToken ct);

    Task<bool> DeleteFieldAsync(Guid userId, Guid fieldId, CancellationToken ct);
}