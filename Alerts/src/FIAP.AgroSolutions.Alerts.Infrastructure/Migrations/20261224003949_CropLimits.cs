using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FIAP.AgroSolutions.Alerts.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class CropLimits : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Crop",
                table: "KnownFields",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "ClearMargin",
                table: "AlertRules",
                type: "decimal(10,2)",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Crop",
                table: "KnownFields");

            migrationBuilder.DropColumn(
                name: "ClearMargin",
                table: "AlertRules");
        }
    }
}
