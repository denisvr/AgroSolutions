using System.ComponentModel.DataAnnotations;

namespace FIAP.AgroSolutions.ServiceDefaults;

/// <summary>Rejects an identifier that is missing or all zeros. "Required" alone accepts the zeros.</summary>
public sealed class NotEmptyAttribute : RequiredAttribute
{
    public override bool IsValid(object? value) => base.IsValid(value) && !Guid.Empty.Equals(value);
}
