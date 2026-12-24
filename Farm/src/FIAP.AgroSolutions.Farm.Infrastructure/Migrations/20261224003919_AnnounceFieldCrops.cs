using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FIAP.AgroSolutions.Farm.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AnnounceFieldCrops : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Announces every existing field again, now with its crop.
            migrationBuilder.Sql("""
                INSERT INTO OutboxMessages (Id, Type, Payload, OccurredAtUtc)
                SELECT NEWID(), 'FieldChanged',
                       CONCAT('{"fieldId":"', Id, '","ownerUserId":"', OwnerUserId, '","deleted":false,"crop":"',
                              STRING_ESCAPE(Crop, 'json'), '"}'),
                       SYSUTCDATETIME()
                FROM Fields
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
        }
    }
}
