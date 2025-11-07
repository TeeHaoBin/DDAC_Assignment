using Amazon.BedrockRuntime;
using Amazon.BedrockRuntime.Model;
using Amazon.DynamoDBv2;
using Amazon.DynamoDBv2.Model;
using Microsoft.AspNetCore.Mvc;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Runtime.CompilerServices;
using System.Threading.Tasks;

namespace MedPal.Api.Controllers
{
    public record AddMessageRequest(string SessionId, string Message, string? DocumentId);
    public record ChatMessage(string ChatSessionId, string Timestamp, string MessageId, string Sender, string Message);
    public record ChatSession(string SessionId, string LastMessage, string Timestamp, int MessageCount);

    [ApiController]
    [Route("api/[controller]")]
    public class ChatController : ControllerBase
    {
        private readonly IAmazonDynamoDB _dynamoDbClient;
        private readonly IAmazonBedrockRuntime _bedrockRuntimeClient;
        private readonly IConfiguration _configuration;

        public ChatController(IAmazonDynamoDB dynamoDbClient, IAmazonBedrockRuntime bedrockRuntimeClient, IConfiguration configuration)
        {
            _dynamoDbClient = dynamoDbClient;
            _bedrockRuntimeClient = bedrockRuntimeClient;
            _configuration = configuration;
        }

        [HttpGet("sessions")]
        public async Task<IActionResult> GetChatSessions()
        {
            try
            {
                var tableName = _configuration["DynamoDB:ChatTableName"] ?? "medpal-chat";
                var scanRequest = new ScanRequest { TableName = tableName };
                var scanResponse = await _dynamoDbClient.ScanAsync(scanRequest);

                var messages = scanResponse.Items.Select(ParseChatMessage).ToList();

                var sessions = messages
                    .GroupBy(m => m.ChatSessionId)
                    .Select(g =>
                    {
                        var lastMessage = g.OrderByDescending(m => m.Timestamp).First();
                        return new ChatSession(g.Key, lastMessage.Message, lastMessage.Timestamp, g.Count());
                    })
                    .OrderByDescending(s => s.Timestamp)
                    .ToList();

                return Ok(sessions);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Failed to get chat sessions", error = ex.Message });
            }
        }

        [HttpGet("sessions/{sessionId}")]
        public async Task<IActionResult> GetChatHistory(string sessionId)
        {
            try
            {
                var messages = await GetMessagesForSession(sessionId);
                return Ok(messages);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Failed to get chat history", error = ex.Message });
            }
        }

        [HttpPost("message")]
        public async Task<IActionResult> AddMessage([FromBody] AddMessageRequest request)
        {
            // This is the non-streaming version. We will keep it for now.
            try
            {
                var userMessage = await SaveMessage(request.SessionId, "User", request.Message);

                string? documentContext = null;
                if (!string.IsNullOrEmpty(request.DocumentId))
                {
                    documentContext = await GetDocumentContext(request.DocumentId);
                    if (documentContext == null)
                    {
                        return NotFound(new { message = "Document not found" });
                    }
                }

                var history = await GetMessagesForSession(request.SessionId);
                var aiResponse = await InvokeBedrock(history, documentContext);

                var aiMessage = await SaveMessage(request.SessionId, "AI", aiResponse);

                return Ok(aiMessage);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Failed to add message", error = ex.Message });
            }
        }

        [HttpPost("message/stream")]
        public async Task AddMessageStream([FromBody] AddMessageRequest request, CancellationToken cancellationToken)
        {
            Response.ContentType = "text/plain";
            var userMessage = await SaveMessage(request.SessionId, "User", request.Message);

            string? documentContext = null;
            if (!string.IsNullOrEmpty(request.DocumentId))
            {
                documentContext = await GetDocumentContext(request.DocumentId);
            }

            var history = await GetMessagesForSession(request.SessionId);
            
            var fullResponse = new StringBuilder();
            await foreach (var chunk in InvokeBedrockStream(history, documentContext, cancellationToken))
            {
                if (!string.IsNullOrEmpty(chunk))
                {
                    fullResponse.Append(chunk);
                    await Response.WriteAsync(chunk, cancellationToken);
                    await Response.Body.FlushAsync(cancellationToken);
                }
            }

            await SaveMessage(request.SessionId, "AI", fullResponse.ToString());
        }

        [HttpDelete("sessions/{sessionId}")]
        public async Task<IActionResult> DeleteChatSession(string sessionId)
        {
            try
            {
                var messages = await GetMessagesForSession(sessionId);
                var tableName = _configuration["DynamoDB:ChatTableName"] ?? "medpal-chat";

                foreach (var message in messages)
                {
                    var deleteRequest = new DeleteItemRequest
                    {
                        TableName = tableName,
                        Key = new Dictionary<string, AttributeValue>
                        {
                            { "ChatSessionId", new AttributeValue { S = message.ChatSessionId } },
                            { "Timestamp", new AttributeValue { S = message.Timestamp } }
                        }
                    };
                    await _dynamoDbClient.DeleteItemAsync(deleteRequest);
                }

                return Ok(new { message = $"Successfully deleted {messages.Count} messages from session {sessionId}" });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Failed to delete chat session", error = ex.Message });
            }
        }

        private async IAsyncEnumerable<string> InvokeBedrockStream(List<ChatMessage> messages, string? documentContext, [EnumeratorCancellation] CancellationToken cancellationToken)
        {
            var modelId = _configuration["Bedrock:ModelId"] ?? "anthropic.claude-3-5-sonnet-20240620-v1:0";
            var systemPrompt = @"You are MedPal, an AI medical assistant with deep expertise in healthcare, medicine, and medical literature. Your role is to:

1. Provide accurate, evidence-based medical information
2. Help interpret medical documents and reports
3. Assist with medical queries while emphasizing the importance of professional medical consultation
4. Maintain patient privacy and confidentiality
5. Use clear, accessible language while maintaining medical accuracy

**Formatting Guidelines:**
- Use **bold text** for important medical terms, conditions, and key points
- Use *italics* for emphasis and medical terminology definitions
- Use bullet points (- or *) for lists of symptoms, treatments, or recommendations
- Use numbered lists (1., 2., 3.) for step-by-step instructions or prioritized information
- Use > blockquotes for important warnings or critical medical advice
- Structure your responses with clear headings using ## or ###
- Use `inline code` for specific measurements, dosages, or technical terms

**Content Guidelines:**
- Always recommend consulting healthcare professionals for specific medical advice
- Be thorough but concise in your responses
- If analyzing medical documents, provide structured summaries with clear headings
- Highlight any concerning findings that warrant immediate medical attention
- Maintain empathy and professionalism in all interactions
- Use markdown formatting to make medical information more readable and organized";

            if (!string.IsNullOrEmpty(documentContext))
            {
                systemPrompt += $"\n\nYou are also analyzing an uploaded medical document or image. Here is the context from the file:\n\n{documentContext}";
            }

            var conversation = messages.Select(m => new { role = m.Sender.ToLower() == "ai" ? "assistant" : "user", content = m.Message }).ToList();

            var requestBody = JsonSerializer.Serialize(new
            {
                anthropic_version = "bedrock-2023-05-31",
                max_tokens = 2048,
                system = systemPrompt,
                messages = conversation
            });

            var bedrockRequest = new InvokeModelWithResponseStreamRequest
            {
                ModelId = modelId,
                ContentType = "application/json",
                Accept = "application/json",
                Body = new MemoryStream(Encoding.UTF8.GetBytes(requestBody))
            };

            var bedrockResponse = await _bedrockRuntimeClient.InvokeModelWithResponseStreamAsync(bedrockRequest, cancellationToken);
            var responseStream = bedrockResponse.Body;

            await foreach (var responseEvent in bedrockResponse.Body)
            {
                if (cancellationToken.IsCancellationRequested) 
                {
                    break;
                }

                if (responseEvent is PayloadPart payload)
                {
                    var chunk = JsonDocument.Parse(payload.Bytes).RootElement;
                    if (chunk.TryGetProperty("type", out var type) && type.GetString() == "content_block_delta")
                    {
                        if (chunk.TryGetProperty("delta", out var delta) && delta.TryGetProperty("text", out var text))
                        {
                            yield return text.GetString() ?? "";
                        }
                    }
                }
            }
        }

        private async Task<string> InvokeBedrock(List<ChatMessage> messages, string? documentContext)
        {
            var fullResponse = new StringBuilder();
            await foreach (var chunk in InvokeBedrockStream(messages, documentContext, CancellationToken.None))
            {
                fullResponse.Append(chunk);
            }
            return fullResponse.ToString();
        }

        private async Task<string?> GetDocumentContext(string documentId)
        {
            var tableName = _configuration["DynamoDB:TableName"] ?? "medpal-documents";
            var getItemRequest = new GetItemRequest
            {
                TableName = tableName,
                Key = new Dictionary<string, AttributeValue>
                {
                    { "documentId", new AttributeValue { S = documentId } }
                }
            };

            var getItemResponse = await _dynamoDbClient.GetItemAsync(getItemRequest);
            if (getItemResponse.Item.Count == 0 || !getItemResponse.Item.ContainsKey("extractedText"))
            {
                return null;
            }

            return getItemResponse.Item["extractedText"].S;
        }

        private async Task<List<ChatMessage>> GetMessagesForSession(string sessionId)
        {
            var tableName = _configuration["DynamoDB:ChatTableName"] ?? "medpal-chat";
            var queryRequest = new QueryRequest
            {
                TableName = tableName,
                KeyConditionExpression = "ChatSessionId = :v_sessionId",
                ExpressionAttributeValues = new Dictionary<string, AttributeValue>
                {
                    { ":v_sessionId", new AttributeValue { S = sessionId } }
                }
            };
            var queryResponse = await _dynamoDbClient.QueryAsync(queryRequest);
            return queryResponse.Items.Select(ParseChatMessage).OrderBy(m => m.Timestamp).ToList();
        }

        private async Task<ChatMessage> SaveMessage(string sessionId, string sender, string messageText)
        {
            var tableName = _configuration["DynamoDB:ChatTableName"] ?? "medpal-chat";
            var message = new ChatMessage(sessionId, DateTime.UtcNow.ToString("o"), Guid.NewGuid().ToString(), sender, messageText);

            var item = new Dictionary<string, AttributeValue>
            {
                { "ChatSessionId", new AttributeValue { S = message.ChatSessionId } },
                { "Timestamp", new AttributeValue { S = message.Timestamp } },
                { "MessageId", new AttributeValue { S = message.MessageId } },
                { "Sender", new AttributeValue { S = message.Sender } },
                { "Message", new AttributeValue { S = message.Message } }
            };

            var putItemRequest = new PutItemRequest { TableName = tableName, Item = item };
            await _dynamoDbClient.PutItemAsync(putItemRequest);
            return message;
        }

        private ChatMessage ParseChatMessage(Dictionary<string, AttributeValue> item)
        {
            return new ChatMessage(
                item["ChatSessionId"].S,
                item["Timestamp"].S,
                item["MessageId"].S,
                item["Sender"].S,
                item["Message"].S
            );
        }
    }
}
