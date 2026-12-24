using System.Text.Json;
using System.Text.Json.Serialization;

namespace FIAP.AgroSolutions.ServiceDefaults;

/// <summary>
/// The databases keep UTC but return dates without a kind, which would be written without "Z" and
/// read by a browser as local time. Applies to API requests and responses only, not to events.
/// </summary>
internal sealed class UtcDateTimeConverter : JsonConverter<DateTime>
{
    public override DateTime Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
        reader.GetDateTime();

    public override void Write(Utf8JsonWriter writer, DateTime value, JsonSerializerOptions options) =>
        writer.WriteStringValue(value.Kind == DateTimeKind.Unspecified
            ? DateTime.SpecifyKind(value, DateTimeKind.Utc)
            : value);
}
