using FIAP.AgroSolutions.Alerts.Application.Abstractions;
using FIAP.AgroSolutions.Alerts.Application.DTOs;
using FIAP.AgroSolutions.Alerts.Application.Services;
using FIAP.AgroSolutions.Alerts.Infrastructure.Consumers;
using FIAP.AgroSolutions.Alerts.Infrastructure.Monitoring;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence;
using FIAP.AgroSolutions.Alerts.Infrastructure.Persistence.Seed;
using FIAP.AgroSolutions.Alerts.Infrastructure.Queries;
using FIAP.AgroSolutions.Alerts.Infrastructure.Repositories;
using FIAP.AgroSolutions.Messaging;
using FIAP.AgroSolutions.ServiceDefaults;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

// "redeliver <fila>" devolve as mensagens mortas e sai, sem subir a API.
if (RedeliverCommand.TryRun(args, builder.Configuration))
{
    return;
}

builder.AddServiceDefaults("Alerts API", "agro-alerts", "AlertsDb");
// Sem isto, um objeto que pode ser nulo (values) sai como obrigatório no documento OpenAPI.
builder.Services.AddSwaggerGen(c => c.UseAllOfToExtendReferenceSchemas());

builder.Services.AddDbContext<AlertsDbContext>(o =>
    o.UseSqlServer(builder.Configuration.GetConnectionString("AlertsDb")));

builder.Services.AddScoped<IAlertRepository, AlertRepository>();
builder.Services.AddScoped<IFieldStateRepository, FieldStateRepository>();
builder.Services.AddScoped<IAlertRuleRepository, AlertRuleRepository>();
builder.Services.AddScoped<IReadingsQuery, ReadingsQuery>();
builder.Services.AddScoped<ISensorReadingsQuery, SensorReadingsQuery>();
builder.Services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<AlertsDbContext>());

builder.Services.AddScoped<AlertEngineService>();
builder.Services.AddScoped<AlertsQueryService>();
builder.Services.AddScoped<SensorsQueryService>();
builder.Services.AddScoped<RuleEngineQueryService>();
builder.Services.AddScoped<SilentSensorService>();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddHostedService<SilentSensorMonitor>();

builder.Services.AddMessaging(builder.Configuration);
builder.Services.AddQueueConsumer<SensorReadingReceivedEvent, SensorReadingHandler>(Topology.SensorReadings);
builder.Services.AddKnownFields<AlertsDbContext>(Topology.AlertsFields);

var app = builder.Build();

if (app.Configuration.GetValue<bool>("RunMigrations"))
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AlertsDbContext>();
    await db.Database.MigrateAsync();

    if (app.Environment.IsDevelopment())
    {
        await RulesSeeder.SeedAsync(db);
    }
}

app.UseServiceDefaults();

app.Run();
