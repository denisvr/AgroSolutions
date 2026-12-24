using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FIAP.AgroSolutions.SensorIngestion.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class UniqueReading : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // O índice é único: antes dele saem as repetidas exatas, ficando a primeira recebida.
            migrationBuilder.Sql("""
                DELETE FROM SensorReadings WHERE Id IN (
                    SELECT Id FROM (
                        SELECT Id, ROW_NUMBER() OVER (
                            PARTITION BY FieldId, MeasuredAtUtc, SoilMoisturePercent, TemperatureC, RainMm
                            ORDER BY ReceivedAtUtc, Id) AS Position
                        FROM SensorReadings) AS Numbered
                    WHERE Position > 1);
                """);

            migrationBuilder.DropIndex(
                name: "IX_SensorReadings_FieldId_MeasuredAtUtc",
                table: "SensorReadings");

            migrationBuilder.CreateIndex(
                name: "IX_SensorReadings_FieldId_MeasuredAtUtc_SoilMoisturePercent_TemperatureC_RainMm",
                table: "SensorReadings",
                columns: new[] { "FieldId", "MeasuredAtUtc", "SoilMoisturePercent", "TemperatureC", "RainMm" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_SensorReadings_FieldId_MeasuredAtUtc_SoilMoisturePercent_TemperatureC_RainMm",
                table: "SensorReadings");

            migrationBuilder.CreateIndex(
                name: "IX_SensorReadings_FieldId_MeasuredAtUtc",
                table: "SensorReadings",
                columns: new[] { "FieldId", "MeasuredAtUtc" });
        }
    }
}
