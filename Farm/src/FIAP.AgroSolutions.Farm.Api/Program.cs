using FIAP.AgroSolutions.Farm.Application.Abstractions;
using FIAP.AgroSolutions.Farm.Application.Services;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence;
using FIAP.AgroSolutions.Farm.Infrastructure.Persistence.Seed;
using FIAP.AgroSolutions.Farm.Infrastructure.Repositories;
using FIAP.AgroSolutions.Farm.Infrastructure.Services;
using FIAP.AgroSolutions.Messaging;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// "redeliver <fila>" devolve as mensagens mortas e sai, sem subir a API.
if (RedeliverCommand.TryRun(args, builder.Configuration))
{
    return;
}

builder.AddServiceDefaults("Farm API", "agro-farm", "FarmDb");

builder.Services.AddDbContext<FarmDbContext>(o =>
    o.UseSqlServer(builder.Configuration.GetConnectionString("FarmDb")));

builder.Services.AddScoped<IFarmService, FarmService>();
builder.Services.AddScoped<IFarmRepository, FarmRepository>();
builder.Services.AddScoped<IFieldRepository, FieldRepository>();

builder.Services.AddMessaging(builder.Configuration);
builder.Services.AddOutboxPublisher<FarmDbContext>(Topology.Fields, routingKey: "");

builder.Services.AddMemoryCache();
builder.Services.AddHttpClient("openmeteo", c => c.BaseAddress = new Uri("https://api.open-meteo.com/"));
builder.Services.AddScoped<IWeatherQueryService, WeatherQueryService>();

var app = builder.Build();

if (app.Configuration.GetValue<bool>("RunMigrations"))
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<FarmDbContext>();
    await db.Database.MigrateAsync();

    if (app.Environment.IsDevelopment())
    {
        await SeedData.EnsureSeededAsync(db);
    }
}

app.UseServiceDefaults();

app.Run();
