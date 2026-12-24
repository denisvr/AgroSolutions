using FIAP.AgroSolutions.Messaging;
using FIAP.AgroSolutions.SensorIngestion.Api.Authentication;
using FIAP.AgroSolutions.SensorIngestion.Application.Abstractions;
using FIAP.AgroSolutions.SensorIngestion.Application.Services;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.External;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Outbox;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Persistence;
using FIAP.AgroSolutions.SensorIngestion.Infrastructure.Repositories;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.EntityFrameworkCore;
using Swashbuckle.AspNetCore.SwaggerGen;

var builder = WebApplication.CreateBuilder(args);

// "redeliver <fila>" devolve as mensagens mortas e sai, sem subir a API.
if (RedeliverCommand.TryRun(args, builder.Configuration))
{
    return;
}

builder.AddServiceDefaults("Sensor Ingestion API", "agro-sensor-ingestion", "SensorIngestionDb");

builder.Services.AddDbContext<IngestionDbContext>(o =>
    o.UseSqlServer(builder.Configuration.GetConnectionString("SensorIngestionDb")));

builder.Services.AddScoped<IReadingRepository, ReadingRepository>();
builder.Services.AddScoped<IOutboxWriter, OutboxWriter>();
builder.Services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<IngestionDbContext>());
builder.Services.AddScoped<ReadingService>();
builder.Services.AddScoped<SensorSimulatorService>();
builder.Services.AddScoped<ISensorKeyRepository, SensorKeyRepository>();
builder.Services.AddScoped<SensorKeyService>();

builder.Services.AddSensorKeyAuthentication();
builder.Services.Configure<SwaggerGenOptions>(o => o.OperationFilter<SensorKeyHeaderInSwagger>());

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
