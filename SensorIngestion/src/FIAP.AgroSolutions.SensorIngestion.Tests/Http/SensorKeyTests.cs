using FIAP.AgroSolutions.SensorIngestion.Application.DTOs;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.Testing;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace FIAP.AgroSolutions.SensorIngestion.Tests.Http;

/// <summary>A sensor sends the readings of one field with the key of that field.</summary>
public class SensorKeyTests(ApiFactory<Program, IngestionDbContext> api)
    : IClassFixture<ApiFactory<Program, IngestionDbContext>>
{
    private const string Header = "X-Sensor-Key";
    private readonly Guid _ownerId = Guid.NewGuid();

    [Fact]
    public async Task The_key_is_shown_once_and_only_its_hash_is_stored()
    {
        var fieldId = await NewField();
        var owner = api.CreateClientFor(_ownerId);

        var before = await owner.GetFromJsonAsync<JsonElement>(Path(fieldId));
        before.GetProperty("exists").GetBoolean().Should().BeFalse();

        var response = await owner.PostAsync(Path(fieldId), null);

        response.StatusCode.Should().Be(HttpStatusCode.Created);
        response.Headers.CacheControl!.NoStore.Should().BeTrue();
        var created = await response.Content.ReadFromJsonAsync<JsonElement>();
        var key = created.GetProperty("key").GetString()!;
        key.Should().MatchRegex("^agro_[A-Za-z0-9_-]{43}$");
        created.GetProperty("createdAtUtc").GetString().Should().EndWith("Z");

        var after = await owner.GetStringAsync(Path(fieldId));
        after.Should().NotContain(key);
        var status = JsonSerializer.Deserialize<JsonElement>(after);
        status.GetProperty("exists").GetBoolean().Should().BeTrue();
        status.GetProperty("createdAtUtc").GetString().Should().EndWith("Z");
        status.GetProperty("lastUsedAtUtc").ValueKind.Should().Be(JsonValueKind.Null);

        using var scope = api.Services.CreateScope();
        var hashes = await scope.ServiceProvider.GetRequiredService<IngestionDbContext>().Database
            .SqlQueryRaw<byte[]>("SELECT KeyHash AS Value FROM SensorKeys").ToListAsync();
        hashes.Should().Contain(h => h.SequenceEqual(SHA256.HashData(Encoding.UTF8.GetBytes(key))));
    }

    [Fact]
    public async Task A_key_sends_readings_of_its_field()
    {
        var fieldId = await NewField();
        var key = await NewKey(fieldId);

        var response = await Send(Sensor(key), fieldId);

        response.StatusCode.Should().Be(HttpStatusCode.Created);
        (await Stored(fieldId)).Should().ContainSingle();
    }

    [Fact]
    public async Task A_key_does_not_send_readings_of_another_field_of_the_same_farmer()
    {
        var (mine, other) = (await NewField(), await NewField());
        var key = await NewKey(mine);

        (await Send(Sensor(key), other)).StatusCode.Should().Be(HttpStatusCode.NotFound);

        (await Stored(other)).Should().BeEmpty();
    }

    [Fact]
    public async Task A_key_works_on_no_other_endpoint()
    {
        var fieldId = await NewField();
        var sensor = Sensor(await NewKey(fieldId));

        foreach (var (method, path) in new[]
        {
            (HttpMethod.Get, $"/api/readings?fieldId={fieldId}"),
            (HttpMethod.Get, Path(fieldId)),
            (HttpMethod.Post, Path(fieldId)),
            (HttpMethod.Delete, Path(fieldId)),
            (HttpMethod.Post, $"/api/simulate/burst?fieldId={fieldId}&count=1"),
        })
        {
            var response = await sensor.SendAsync(new HttpRequestMessage(method, path));
            response.StatusCode.Should().Be(HttpStatusCode.Unauthorized, $"{method} {path}");
        }
    }

    [Theory]
    [InlineData("agro_wrong")]
    [InlineData("")]
    public async Task An_unknown_key_is_refused(string key)
    {
        var fieldId = await NewField();
        await NewKey(fieldId);

        (await Send(Sensor(key), fieldId)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task A_replaced_key_stops_working()
    {
        var fieldId = await NewField();
        var old = await NewKey(fieldId);
        var current = await NewKey(fieldId);

        (await Send(Sensor(old), fieldId)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await Send(Sensor(current), fieldId)).StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Fact]
    public async Task A_deleted_key_stops_working_and_deleting_again_is_fine()
    {
        var fieldId = await NewField();
        var key = await NewKey(fieldId);
        var owner = api.CreateClientFor(_ownerId);

        (await owner.DeleteAsync(Path(fieldId))).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await owner.DeleteAsync(Path(fieldId))).StatusCode.Should().Be(HttpStatusCode.NoContent);

        (await Send(Sensor(key), fieldId)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await owner.GetFromJsonAsync<JsonElement>(Path(fieldId))).GetProperty("exists").GetBoolean().Should().BeFalse();
    }

    [Fact]
    public async Task The_key_of_a_deleted_field_stops_working()
    {
        var fieldId = await NewField();
        var key = await NewKey(fieldId);

        await api.AnnounceFieldAsync(fieldId, _ownerId, deleted: true);

        (await Send(Sensor(key), fieldId)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    // Com o cabeçalho do sensor, só a chave vale: o token que vier junto é ignorado.
    [Fact]
    public async Task With_both_headers_the_key_decides()
    {
        var (mine, other) = (await NewField(), await NewField());
        var key = await NewKey(mine);
        var owner = api.CreateClientFor(_ownerId);
        owner.DefaultRequestHeaders.Add(Header, "agro_wrong");
        var stranger = api.CreateClientFor(Guid.NewGuid());
        stranger.DefaultRequestHeaders.Add(Header, key);

        (await Send(owner, mine)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await Send(stranger, mine)).StatusCode.Should().Be(HttpStatusCode.Created);

        owner.DefaultRequestHeaders.Remove(Header);
        owner.DefaultRequestHeaders.Add(Header, key);
        (await Send(owner, other)).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task The_last_use_is_written_at_most_once_a_minute()
    {
        var fieldId = await NewField();
        var sensor = Sensor(await NewKey(fieldId));

        await Send(sensor, fieldId);
        (await LastUsed(fieldId)).Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromSeconds(10));

        var recent = await SetLastUsed(fieldId, DateTime.UtcNow.AddSeconds(-30));
        await Send(sensor, fieldId);
        (await LastUsed(fieldId)).Should().Be(recent);

        await SetLastUsed(fieldId, DateTime.UtcNow.AddMinutes(-2));
        await Send(sensor, fieldId);
        (await LastUsed(fieldId)).Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromSeconds(10));
    }

    [Fact]
    public async Task A_failure_to_write_the_last_use_does_not_lose_the_reading()
    {
        // Uma API própria: o gatilho quebraria os outros testes.
        await using var own = new ApiFactory<Program, IngestionDbContext>();
        var fieldId = Guid.NewGuid();
        var owner = own.CreateClientFor(_ownerId);
        await own.AnnounceFieldAsync(fieldId, _ownerId);
        var key = await CreateKey(owner, fieldId);
        using (var scope = own.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<IngestionDbContext>().Database.ExecuteSqlRawAsync(
                "CREATE TRIGGER no_touch BEFORE UPDATE ON SensorKeys BEGIN SELECT RAISE(ABORT, 'no'); END");
        }

        var sensor = own.CreateClient();
        sensor.DefaultRequestHeaders.Add(Header, key);

        (await Send(sensor, fieldId)).StatusCode.Should().Be(HttpStatusCode.Created);
        (await owner.GetFromJsonAsync<List<ReadingResponse>>($"/api/readings?fieldId={fieldId}")).Should().ContainSingle();
    }

    private static string Path(Guid fieldId) => $"/api/fields/{fieldId}/sensor-key";

    private async Task<Guid> NewField()
    {
        var fieldId = Guid.NewGuid();
        await api.AnnounceFieldAsync(fieldId, _ownerId);
        return fieldId;
    }

    private Task<string> NewKey(Guid fieldId) => CreateKey(api.CreateClientFor(_ownerId), fieldId);

    private static async Task<string> CreateKey(HttpClient owner, Guid fieldId)
    {
        var response = await owner.PostAsync(Path(fieldId), null);
        response.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("key").GetString()!;
    }

    private HttpClient Sensor(string key)
    {
        var client = api.CreateClient();
        client.DefaultRequestHeaders.Add(Header, key);
        return client;
    }

    private static Task<HttpResponseMessage> Send(HttpClient client, Guid fieldId) =>
        client.PostAsJsonAsync("/api/readings", new CreateReadingRequest(fieldId, 55m, 26.5m, 1.2m, DateTime.UtcNow));

    private async Task<List<ReadingResponse>> Stored(Guid fieldId) =>
        (await api.CreateClientFor(_ownerId).GetFromJsonAsync<List<ReadingResponse>>($"/api/readings?fieldId={fieldId}"))!;

    private async Task<DateTime> LastUsed(Guid fieldId) =>
        (await api.CreateClientFor(_ownerId).GetFromJsonAsync<JsonElement>(Path(fieldId)))
            .GetProperty("lastUsedAtUtc").GetDateTime();

    /// <returns>The value as the API now reports it.</returns>
    private async Task<DateTime> SetLastUsed(Guid fieldId, DateTime value)
    {
        using (var scope = api.Services.CreateScope())
        {
            var rows = await scope.ServiceProvider.GetRequiredService<IngestionDbContext>().Database
                .ExecuteSqlAsync($"UPDATE SensorKeys SET LastUsedAtUtc = {value} WHERE FieldId = {fieldId}");
            rows.Should().Be(1);
        }

        return await LastUsed(fieldId);
    }
}
