using FIAP.AgroSolutions.Messaging.Fields;
using FIAP.AgroSolutions.Messaging.Outbox;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace FIAP.AgroSolutions.Messaging;

public static class MessagingExtensions
{
    public static IServiceCollection AddMessaging(this IServiceCollection services, IConfiguration config) =>
        services.AddSingleton(config.GetSection("RabbitMQ").Get<RabbitMqOptions>() ?? new RabbitMqOptions());

    /// <summary>Publishes the outbox of a database. For a queue, use an empty exchange and the queue name.</summary>
    public static IServiceCollection AddOutboxPublisher<TDbContext>(
        this IServiceCollection services, string exchange, string routingKey)
        where TDbContext : DbContext =>
        services.AddHostedService(sp => new OutboxPublisher<TDbContext>(
            exchange, routingKey,
            sp.GetRequiredService<RabbitMqOptions>(),
            sp.GetRequiredService<IServiceScopeFactory>(),
            sp.GetRequiredService<ILogger<OutboxPublisher<TDbContext>>>()));

    public static IServiceCollection AddQueueConsumer<TMessage, THandler>(this IServiceCollection services, string queue)
        where TMessage : class
        where THandler : class, IMessageHandler<TMessage>
    {
        services.AddScoped<IMessageHandler<TMessage>, THandler>();
        return services.AddHostedService(sp => new QueueConsumer<TMessage>(
            queue,
            sp.GetRequiredService<RabbitMqOptions>(),
            sp.GetRequiredService<IServiceScopeFactory>(),
            sp.GetRequiredService<ILogger<QueueConsumer<TMessage>>>()));
    }

    /// <summary>Keeps a copy of the fields up to date in a database.</summary>
    public static IServiceCollection AddKnownFields<TDbContext>(this IServiceCollection services, string queue)
        where TDbContext : DbContext =>
        services
            .AddScoped<IKnownFields, KnownFields<TDbContext>>()
            .AddQueueConsumer<FieldChanged, FieldChangedHandler<TDbContext>>(queue);
}
