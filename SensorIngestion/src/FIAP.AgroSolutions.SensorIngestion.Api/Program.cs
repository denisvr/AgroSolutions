using FIAP.AgroSolutions.Messaging;
using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.External;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Outbox;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults("Sensor Ingestion API", "agro-sensor-ingestion", "SensorIngestionDb");

builder.Services.AddDbContext<IngestionDbContext>(o =>
    o.UseSqlServer(builder.Configuration.GetConnectionString("SensorIngestionDb")));

builder.Services.AddScoped<IReadingRepository, ReadingRepository>();
builder.Services.AddScoped<IOutboxWriter, OutboxWriter>();
builder.Services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<IngestionDbContext>());
builder.Services.AddScoped<ReadingService>();
builder.Services.AddScoped<SensorSimulatorService>();

builder.Services.AddMessaging(builder.Configuration);
builder.Services.AddOutboxPublisher<IngestionDbContext>(exchange: "", Topology.SensorReadings);
builder.Services.AddKnownFields<IngestionDbContext>(Topology.SensorIngestionFields);

builder.Services.AddHttpClient<IWeatherHistoryClient, OpenMeteoWeatherHistoryClient>(c =>
{
    c.BaseAddress = new Uri("https://archive-api.open-meteo.com/");
    c.Timeout = TimeSpan.FromSeconds(20);
});

var app = builder.Build();

if (app.Configuration.GetValue<bool>("RunMigrations"))
{
    await DatabaseInitializer.EnsureDatabaseMigratedAsync(app.Services);
}

app.UseServiceDefaults();

app.Run();
