namespace FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;

public interface IUnitOfWork
{
    Task<int> SaveChangesAsync(CancellationToken ct);

    /// <summary>Esquece o que ainda não foi salvo, depois de um commit que falhou.</summary>
    void DiscardChanges();
}