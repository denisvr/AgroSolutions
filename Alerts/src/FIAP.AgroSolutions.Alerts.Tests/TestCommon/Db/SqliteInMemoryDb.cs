using Microsoft.Data.Sqlite;

namespace FIAP.AgroSolutions.Alerts.Tests.TestCommon.Db;

public sealed class SqliteInMemoryDb : IAsyncDisposable
{
    public SqliteConnection Connection { get; }

    public SqliteInMemoryDb()
    {
        Connection = new SqliteConnection("DataSource=:memory:");
        Connection.Open();
    }

    public ValueTask DisposeAsync() => Connection.DisposeAsync();
}