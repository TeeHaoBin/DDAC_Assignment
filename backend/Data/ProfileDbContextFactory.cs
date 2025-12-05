using System;
using System.IO;
using System.Linq;
using System.Text.Json;
using Backend.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using Pomelo.EntityFrameworkCore.MySql.Infrastructure;

namespace Backend.Data
{
    // Design-time factory used by dotnet-ef so EF tools don't try to run your app's Program.cs
    public class ProfileDbContextFactory : IDesignTimeDbContextFactory<ProfileDbContext>
    {
        public ProfileDbContext CreateDbContext(string[] args)
        {
            // Try env var first, then appsettings.json. If none found, fall back to InMemory for design-time.
            var conn = Environment.GetEnvironmentVariable("DEFAULT_CONNECTION") ?? GetConnectionFromAppSettings();

            var optionsBuilder = new DbContextOptionsBuilder<ProfileDbContext>();

            if (!string.IsNullOrWhiteSpace(conn))
            {
                // Use a fixed server version to prevent ServerVersion.AutoDetect from trying to connect at design-time.
                var serverVersion = new MySqlServerVersion(new Version(8, 0, 30));
                optionsBuilder.UseMySql(conn, serverVersion);
            }
            else
            {
                // No connection string available or accessible at design-time — use InMemory so dotnet-ef can create migrations.
                optionsBuilder.UseInMemoryDatabase("DesignTime_ProfileDb");
            }

            return new ProfileDbContext(optionsBuilder.Options);
        }

        private static string? GetConnectionFromAppSettings()
        {
            // Check a few likely paths to find appsettings.json when running design-time tools
            var probePaths = new[]
            {
                Path.Combine(Directory.GetCurrentDirectory(), "appsettings.json"),
                Path.Combine(AppContext.BaseDirectory, "appsettings.json"),
                Path.Combine(AppContext.BaseDirectory, "..", "..", "appsettings.json"),
                Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "appsettings.json")
            }
            .Select(p => Path.GetFullPath(p))
            .Distinct();

            foreach (var path in probePaths)
            {
                if (!File.Exists(path)) continue;

                try
                {
                    using var doc = JsonDocument.Parse(File.ReadAllText(path));
                    if (doc.RootElement.TryGetProperty("ConnectionStrings", out var cs) &&
                        cs.TryGetProperty("DefaultConnection", out var def) &&
                        !string.IsNullOrWhiteSpace(def.GetString()))
                    {
                        return def.GetString();
                    }
                }
                catch
                {
                    // ignore parse errors and continue
                }
            }

            return null;
        }
    }
}