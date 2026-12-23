using RabbitMQ.Client;

namespace FIAP.AgroSolutions.Messaging;

/// <summary>
/// Every queue and exchange of the system. All services declare all of it, so an event
/// is kept for a consumer that has not started yet.
/// </summary>
public static class Topology
{
    /// <summary>Queue: Sensor Ingestion to Alerts.</summary>
    public const string SensorReadings = "sensor.readings";

    /// <summary>Exchange: Farm to every service that keeps a copy of the fields.</summary>
    public const string Fields = "farm.fields";

    public const string SensorIngestionFields = "sensor-ingestion.fields";
    public const string AlertsFields = "alerts.fields";

    public static string DeadLetter(string queue) => $"{queue}.dead";

    internal static void Declare(IModel channel)
    {
        foreach (var queue in new[] { SensorReadings, SensorIngestionFields, AlertsFields })
        {
            channel.QueueDeclare(queue, durable: true, exclusive: false, autoDelete: false);
            channel.QueueDeclare(DeadLetter(queue), durable: true, exclusive: false, autoDelete: false);
        }

        channel.ExchangeDeclare(Fields, ExchangeType.Fanout, durable: true);
        channel.QueueBind(SensorIngestionFields, Fields, routingKey: "");
        channel.QueueBind(AlertsFields, Fields, routingKey: "");
    }
}
