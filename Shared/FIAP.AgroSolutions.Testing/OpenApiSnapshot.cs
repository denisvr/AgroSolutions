using System.Text.Json;
using System.Text.Json.Nodes;

namespace FIAP.AgroSolutions.Testing;

/// <summary>
/// Compares the OpenAPI document of an API with the copy committed for the front end,
/// which generates its types from it. With UPDATE_OPENAPI=1 the copy is written instead.
/// </summary>
public static class OpenApiSnapshot
{
    private const string Folder = "Frontend/agro-frontend/openapi";

    /// <param name="name">File name without extension, such as "farm".</param>
    public static async Task ShouldMatchAsync(HttpClient client, string name)
    {
        var document = JsonNode.Parse(await client.GetStringAsync("/swagger/v1/swagger.json"))!.AsObject();

        // The sign-in section comes from each environment's configuration and no type depends on it.
        document.Remove("security");
        document["components"]!.AsObject().Remove("securitySchemes");

        var actual = Normalise(document.ToJsonString(new JsonSerializerOptions { WriteIndented = true }) + "\n");
        var path = Path.Combine(RepositoryRoot(), Folder, $"{name}.json");

        if (Environment.GetEnvironmentVariable("UPDATE_OPENAPI") == "1")
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await File.WriteAllTextAsync(path, actual);
            return;
        }

        if (!File.Exists(path) || Normalise(await File.ReadAllTextAsync(path)) != actual)
        {
            throw new InvalidOperationException(
                $"{Folder}/{name}.json is out of date. Run this test with UPDATE_OPENAPI=1, " +
                "then `npm run api:types` in Frontend/agro-frontend, and commit both.");
        }
    }

    private static string Normalise(string text) => text.Replace("\r\n", "\n");

    private static string RepositoryRoot()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !Directory.Exists(Path.Combine(directory.FullName, "Frontend")))
        {
            directory = directory.Parent;
        }

        return directory?.FullName ?? throw new InvalidOperationException("Repository root not found.");
    }
}
