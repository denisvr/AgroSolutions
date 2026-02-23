using Microsoft.Data.Sqlite;

namespace FIAP.AgroSolutions.Farm.Tests.TestCommon.Db;

public sealed class SqliteInMemoryDb : IAsyncDisposable
{
    public SqliteConnection Connection { get; }

    public SqliteInMemoryDb()
    {
        Connection = new SqliteConnection("Data Source=:memory:;Cache=Shared");
        Connection.Open();
    }

    public ValueTask DisposeAsync()
    {
        Connection.Close();
        Connection.Dispose();
        return ValueTask.CompletedTask;
    }
}