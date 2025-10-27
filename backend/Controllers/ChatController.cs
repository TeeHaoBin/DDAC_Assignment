
using Amazon.BedrockRuntime;
using Amazon.BedrockRuntime.Model;
using Amazon.DynamoDBv2;
using Amazon.DynamoDBv2.Model;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.AspNetCore.Mvc;
using System.Text;
using System.Text.Json;

namespace MedPal.Api.Controllers
{
    public record ChatRequest(string DocumentId, string Question);

    [ApiController]
    [Route("api/[controller]")]
    public class ChatController : ControllerBase
    {
        private readonly IAmazonS3 _s3Client;
        private readonly IAmazonDynamoDB _dynamoDbClient;
        private readonly IAmazonBedrockRuntime _bedrockRuntimeClient;
        private readonly IConfiguration _configuration;

        public ChatController(IAmazonS3 s3Client, IAmazonDynamoDB dynamoDbClient, IAmazonBedrockRuntime bedrockRuntimeClient, IConfiguration configuration)
        {
            _s3Client = s3Client;
            _dynamoDbClient = dynamoDbClient;
            _bedrockRuntimeClient = bedrockRuntimeClient;
            _configuration = configuration;
        }

        [HttpPost]
        public async Task<IActionResult> PostQuestion([FromBody] ChatRequest request)
        {
            try
            {
                // 1. Look up document in DynamoDB
                var tableName = _configuration["DynamoDB:TableName"] ?? "medpal-documents";
                var getItemRequest = new GetItemRequest
                {
                    TableName = tableName,
                    Key = new Dictionary<string, AttributeValue>
                    {
                        { "documentId", new AttributeValue { S = request.DocumentId } }
                    }
                };

                var getItemResponse = await _dynamoDbClient.GetItemAsync(getItemRequest);
                if (getItemResponse.Item.Count == 0)
                {
                    return NotFound(new { message = "Document not found" });
                }

                var document = getItemResponse.Item;
                var s3Bucket = document["S3Bucket"].S;
                var s3Key = document["ProcessedS3Key"].S; // Assuming the key for processed text

                // 2. Download processed text from S3
                var getObjectRequest = new GetObjectRequest
                {
                    BucketName = s3Bucket,
                    Key = s3Key
                };

                using var getObjectResponse = await _s3Client.GetObjectAsync(getObjectRequest);
                using var streamReader = new StreamReader(getObjectResponse.ResponseStream);
                var documentText = await streamReader.ReadToEndAsync();

                // 3. Construct the prompt for the Bedrock LLM
                var prompt = $"Using the following document, please answer the question.\n\nDocument:\n{documentText}\n\nQuestion: {request.Question}";

                // 4. Use Bedrock client to invoke the model (Claude 3 Sonnet)
                var modelId = "anthropic.claude-3-sonnet-20240229-v1:0";
                var bedrockRequest = new InvokeModelRequest
                {
                    ModelId = modelId,
                    ContentType = "application/json",
                    Accept = "application/json",
                    Body = new MemoryStream(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new
                    {
                        anthropic_version = "bedrock-2023-05-31",
                        max_tokens = 1024,
                        messages = new[]
                        {
                            new { role = "user", content = prompt }
                        }
                    })))
                };

                var bedrockResponse = await _bedrockRuntimeClient.InvokeModelAsync(bedrockRequest);

                // 5. Return the model's response
                var responseBody = JsonDocument.Parse(bedrockResponse.Body).RootElement;
                var answer = responseBody.GetProperty("content")[0].GetProperty("text").GetString();

                return Ok(new { answer });
            }
            catch (Exception ex)
            {
                // Log the exception
                return StatusCode(500, new { message = "An error occurred while processing your request.", error = ex.Message });
            }
        }
    }
}
