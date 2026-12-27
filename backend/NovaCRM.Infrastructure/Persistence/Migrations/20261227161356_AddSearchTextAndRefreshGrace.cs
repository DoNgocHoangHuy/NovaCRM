using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace NovaCRM.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddSearchTextAndRefreshGrace : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ReplacedByTokenHash",
                table: "RefreshTokens",
                type: "nvarchar(128)",
                maxLength: 128,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SearchText",
                table: "Products",
                type: "nvarchar(600)",
                maxLength: 600,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SearchText",
                table: "Opportunities",
                type: "nvarchar(600)",
                maxLength: 600,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SearchText",
                table: "Employees",
                type: "nvarchar(600)",
                maxLength: 600,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SearchText",
                table: "Customers",
                type: "nvarchar(600)",
                maxLength: 600,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SearchText",
                table: "Contracts",
                type: "nvarchar(600)",
                maxLength: 600,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SearchText",
                table: "Activities",
                type: "nvarchar(600)",
                maxLength: 600,
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateIndex(
                name: "IX_Products_SearchText",
                table: "Products",
                column: "SearchText");

            migrationBuilder.CreateIndex(
                name: "IX_Opportunities_SearchText",
                table: "Opportunities",
                column: "SearchText");

            migrationBuilder.CreateIndex(
                name: "IX_Employees_SearchText",
                table: "Employees",
                column: "SearchText");

            migrationBuilder.CreateIndex(
                name: "IX_Customers_SearchText",
                table: "Customers",
                column: "SearchText");

            migrationBuilder.CreateIndex(
                name: "IX_Contracts_SearchText",
                table: "Contracts",
                column: "SearchText");

            migrationBuilder.CreateIndex(
                name: "IX_Activities_SearchText",
                table: "Activities",
                column: "SearchText");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Products_SearchText",
                table: "Products");

            migrationBuilder.DropIndex(
                name: "IX_Opportunities_SearchText",
                table: "Opportunities");

            migrationBuilder.DropIndex(
                name: "IX_Employees_SearchText",
                table: "Employees");

            migrationBuilder.DropIndex(
                name: "IX_Customers_SearchText",
                table: "Customers");

            migrationBuilder.DropIndex(
                name: "IX_Contracts_SearchText",
                table: "Contracts");

            migrationBuilder.DropIndex(
                name: "IX_Activities_SearchText",
                table: "Activities");

            migrationBuilder.DropColumn(
                name: "ReplacedByTokenHash",
                table: "RefreshTokens");

            migrationBuilder.DropColumn(
                name: "SearchText",
                table: "Products");

            migrationBuilder.DropColumn(
                name: "SearchText",
                table: "Opportunities");

            migrationBuilder.DropColumn(
                name: "SearchText",
                table: "Employees");

            migrationBuilder.DropColumn(
                name: "SearchText",
                table: "Customers");

            migrationBuilder.DropColumn(
                name: "SearchText",
                table: "Contracts");

            migrationBuilder.DropColumn(
                name: "SearchText",
                table: "Activities");
        }
    }
}
