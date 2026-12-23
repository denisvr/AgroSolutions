using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FIAP.AgroSolutions.Alerts.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AlertLifecycle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "LastMetAtUtc",
                table: "RuleStates",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ContinuousSinceUtc",
                table: "FieldStates",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "LastMeasuredAtUtc",
                table: "FieldStates",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RuleKey",
                table: "Alerts",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Alerts_FieldId_RuleKey",
                table: "Alerts",
                columns: new[] { "FieldId", "RuleKey" },
                unique: true,
                filter: "[ResolvedAtUtc] IS NULL AND [RuleKey] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Alerts_FieldId_RuleKey",
                table: "Alerts");

            migrationBuilder.DropColumn(
                name: "LastMetAtUtc",
                table: "RuleStates");

            migrationBuilder.DropColumn(
                name: "ContinuousSinceUtc",
                table: "FieldStates");

            migrationBuilder.DropColumn(
                name: "LastMeasuredAtUtc",
                table: "FieldStates");

            migrationBuilder.DropColumn(
                name: "RuleKey",
                table: "Alerts");
        }
    }
}
