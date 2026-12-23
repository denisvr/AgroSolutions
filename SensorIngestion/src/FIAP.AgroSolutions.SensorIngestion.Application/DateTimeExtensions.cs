namespace FIAP.AgroSolutions.SensorIngestion.Application;

internal static class DateTimeExtensions
{
    /// <summary>Converte um horário local e trata como UTC o que veio sem fuso.</summary>
    public static DateTime ToUtc(this DateTime value) => value.Kind == DateTimeKind.Unspecified
        ? DateTime.SpecifyKind(value, DateTimeKind.Utc)
        : value.ToUniversalTime();
}
