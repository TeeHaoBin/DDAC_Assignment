using Amazon;
using Amazon.BedrockRuntime;
using Amazon.CognitoIdentityProvider;
using Amazon.DynamoDBv2;
using Amazon.S3;
using Microsoft.Extensions.Configuration;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using Microsoft.EntityFrameworkCore;
using Backend.Data;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddDefaultAWSOptions(builder.Configuration.GetAWSOptions());
builder.Services.AddAWSService<IAmazonCognitoIdentityProvider>();
builder.Services.AddAWSService<IAmazonS3>();
builder.Services.AddAWSService<IAmazonDynamoDB>();
builder.Services.AddScoped<DynamoDbDocumentService>();
builder.Services.AddSingleton<S3Service>();
builder.Services.AddSingleton<DynamoService>();
builder.Services.AddScoped<S3UploadService>();

// Use connection string from configuration (appsettings.json or environment variables).
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");

if (!string.IsNullOrEmpty(connectionString))
{
    Console.WriteLine("Using configured DB connection string (not displayed).");
    builder.Services.AddDbContext<ProfileDbContext>(options =>
        options.UseMySql(connectionString, ServerVersion.AutoDetect(connectionString)));
}
else
{
    Console.WriteLine("No DB connection string configured - falling back to in-memory database.");
    builder.Services.AddDbContext<ProfileDbContext>(options =>
        options.UseInMemoryDatabase("ProfileInMemory"));
}

builder.Services.AddControllers();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", p =>
    {
        p.WithOrigins(
            "http://localhost:3000",
            "https://localhost:3000"
        )
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials();
    });
});

// 🔥 Proper Cognito JWT Validation
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.Authority =
            $"https://cognito-idp.{builder.Configuration["AWS:Region"]}.amazonaws.com/{builder.Configuration["Cognito:UserPoolId"]}";

        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer =
                $"https://cognito-idp.{builder.Configuration["AWS:Region"]}.amazonaws.com/{builder.Configuration["Cognito:UserPoolId"]}",
            ValidateAudience = true,
            ValidAudience = builder.Configuration["Cognito:ClientId"],
            ValidateLifetime = true,
            RequireSignedTokens = true
        };
    });
builder.Services.AddSingleton<IAmazonBedrockRuntime>(sp =>
    {
        var config = new AmazonBedrockRuntimeConfig
        {
            RegionEndpoint = RegionEndpoint.USEast1
        };

        return new AmazonBedrockRuntimeClient(config);
    });

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();

app.UseCors("AllowFrontend");

app.UseAuthentication(); // validate JWT signature & issuer

app.UseMiddleware<JwtUserMiddleware>(); // extract user sub

app.UseAuthorization();

app.MapControllers();

app.Run();
