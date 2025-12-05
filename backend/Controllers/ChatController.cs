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
    // Updated Models to include UserId
    public record AddMessageRequest(string? SessionId, string Message, string? DocumentId);
    public record ChatMessage(string UserId, string Timestamp, string SessionId, string MessageId, string Sender, string Message, string? DocumentId = null);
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

        // Helper to get user ID from HttpContext
        private string GetCurrentUserId()
        {
            if (HttpContext.Items.TryGetValue("UserId", out var userIdObj) && userIdObj is string userId)
            {
                return userId;
            }
            // Fallback or throw if strictly required. For now, throwing to ensure we catch unauth access.
            throw new UnauthorizedAccessException("User is not authenticated.");
        }

        [HttpGet("sessions")]
        public async Task<IActionResult> GetChatSessions()
        {
            try
            {
                var userId = GetCurrentUserId();
                var tableName = _configuration["DynamoDB:ChatTableName"] ?? "medpal-chat";
                
                var queryRequest = new QueryRequest
                {
                    TableName = tableName,
                    KeyConditionExpression = "UserId = :v_userId",
                    ExpressionAttributeValues = new Dictionary<string, AttributeValue>
                    {
                        { ":v_userId", new AttributeValue { S = userId } }
                    }
                };

                var queryResponse = await _dynamoDbClient.QueryAsync(queryRequest);
                var messages = queryResponse.Items.Select(ParseChatMessage).ToList();

                var sessions = messages
                    .GroupBy(m => m.SessionId)
                    .Select(g =>
                    {
                        var lastMessage = g.OrderByDescending(m => m.Timestamp).First();
                        return new ChatSession(g.Key, lastMessage.Message, lastMessage.Timestamp, g.Count());
                    })
                    .OrderByDescending(s => s.Timestamp)
                    .ToList();

                return Ok(sessions);
            }
            catch (UnauthorizedAccessException ex)
            {
                return Unauthorized(new { message = "Authentication required", error = ex.Message });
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
                var userId = GetCurrentUserId();
                var messages = await GetMessagesForSession(userId, sessionId);
                return Ok(messages);
            }
            catch (UnauthorizedAccessException ex)
            {
                return Unauthorized(new { message = "Authentication required", error = ex.Message });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Failed to get chat history", error = ex.Message });
            }
        }

        [HttpPost("message")]
        public async Task<IActionResult> AddMessage([FromBody] AddMessageRequest request)
        {
            try
            {
                var userId = GetCurrentUserId();
                var sessionId = string.IsNullOrEmpty(request.SessionId) ? $"session_{Guid.NewGuid()}" : request.SessionId;

                var effectiveDocumentId = request.DocumentId;
                if (string.IsNullOrEmpty(effectiveDocumentId))
                {
                    // If no document ID provided, try to find one from the session history
                    var historyForContext = await GetMessagesForSession(userId, sessionId);
                    var lastMessageWithDoc = historyForContext.OrderByDescending(m => m.Timestamp)
                        .FirstOrDefault(m => !string.IsNullOrEmpty(m.DocumentId));
                    
                    if (lastMessageWithDoc != null)
                    {
                        effectiveDocumentId = lastMessageWithDoc.DocumentId;
                        Console.WriteLine($"[DEBUG] Found existing DocumentId {effectiveDocumentId} from session history");
                    }
                }

                var userMessage = await SaveMessage(userId, sessionId, "User", request.Message, effectiveDocumentId);

                string? documentContext = null;
                if (!string.IsNullOrEmpty(effectiveDocumentId))
                {
                    documentContext = await GetDocumentContext(effectiveDocumentId);
                    if (documentContext == null && !string.IsNullOrEmpty(request.DocumentId))
                    {
                        // Only return 404 if the user explicitly provided a document ID that wasn't found
                        // If we inferred it from history and it's gone, we might just want to proceed without context or warn
                        return NotFound(new { message = "Document not found" });
                    }
                }

                var history = await GetMessagesForSession(userId, sessionId);
                var aiResponse = await InvokeBedrock(history, documentContext);

                var aiMessage = await SaveMessage(userId, sessionId, "AI", aiResponse, effectiveDocumentId);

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
            try
            {
                Response.ContentType = "text/plain";
                var userId = GetCurrentUserId();
                var sessionId = string.IsNullOrEmpty(request.SessionId) ? $"session_{Guid.NewGuid()}" : request.SessionId;

                // Return the new session ID in a custom header so the client can pick it up
                Response.Headers.Append("X-Session-Id", sessionId);

                var effectiveDocumentId = request.DocumentId;
                if (string.IsNullOrEmpty(effectiveDocumentId))
                {
                    // If no document ID provided, try to find one from the session history
                    var historyForContext = await GetMessagesForSession(userId, sessionId);
                    var lastMessageWithDoc = historyForContext.OrderByDescending(m => m.Timestamp)
                        .FirstOrDefault(m => !string.IsNullOrEmpty(m.DocumentId));
                    
                    if (lastMessageWithDoc != null)
                    {
                        effectiveDocumentId = lastMessageWithDoc.DocumentId;
                        Console.WriteLine($"[DEBUG] Found existing DocumentId {effectiveDocumentId} from session history");
                    }
                }

                var userMessage = await SaveMessage(userId, sessionId, "User", request.Message, effectiveDocumentId);

                string? documentContext = null;
                if (!string.IsNullOrEmpty(effectiveDocumentId))
                {
                    documentContext = await GetDocumentContext(effectiveDocumentId);
                }

                var history = await GetMessagesForSession(userId, sessionId);

                var fullResponse = new StringBuilder();
                const int maxRetries = 5;
                int retries = 0;
                bool success = false;

                while (retries < maxRetries && !success && !cancellationToken.IsCancellationRequested)
                {
                    try
                    {
                        // Clear the response for the new attempt
                        fullResponse.Clear();
                        
                        await foreach (var chunk in InvokeBedrockStream(history, documentContext, cancellationToken))
                        {
                            if (!string.IsNullOrEmpty(chunk))
                            {
                                fullResponse.Append(chunk);
                                await Response.WriteAsync(chunk, cancellationToken);
                                await Response.Body.FlushAsync(cancellationToken);
                            }
                        }
                        success = true; // If we finish the loop without an exception, we're done.
                    }
                    catch (Amazon.BedrockRuntime.Model.ThrottlingException)
                    {
                        retries++;
                        if (retries >= maxRetries)
                        {
                            throw; // Re-throw the exception if we've exhausted all retries
                        }

                        // Calculate delay with exponential backoff + some jitter
                        var delay = TimeSpan.FromSeconds(Math.Pow(2, retries)) + TimeSpan.FromMilliseconds(new Random().Next(0, 1000));
                        Console.WriteLine($"[WARN] Bedrock API throttled. Retrying in {delay.TotalSeconds:F1} seconds... (Attempt {retries}/{maxRetries})");
                        await Task.Delay(delay, cancellationToken);
                    }
                }

                try
                {
                    if (success)
                    {
                        await SaveMessage(userId, sessionId, "AI", fullResponse.ToString(), effectiveDocumentId);
                    }
                }
                catch (Exception ex)
                {
                    // Log the failure to save the AI's response.
                    // We can't send an error to the client because the response stream is already closed/completed.
                    Console.WriteLine($"[ERROR] Failed to save AI response for session {sessionId}: {ex}");
                }
            }
            catch (Exception ex)
            {
                // Log the full exception to the server console for detailed debugging
                Console.WriteLine($"[ERROR] in AddMessageStream: {ex}");

                // Also, send a detailed error message back to the client
                if (!Response.HasStarted)
                {
                    Response.ContentType = "application/json";
                    Response.StatusCode = 500;
                    var errorResponse = new { message = "An internal server error occurred.", error = ex.Message, details = ex.ToString() };
                    await Response.WriteAsync(System.Text.Json.JsonSerializer.Serialize(errorResponse), cancellationToken);
                }
            }
        }

        [HttpDelete("sessions/{sessionId}")]
        public async Task<IActionResult> DeleteChatSession(string sessionId)
        {
            try
            {
                var userId = GetCurrentUserId();
                var messages = await GetMessagesForSession(userId, sessionId);
                var tableName = _configuration["DynamoDB:ChatTableName"] ?? "medpal-chat";

                if (!messages.Any())
                {
                    return Ok(new { message = "No messages found for this session." });
                }

                var writeRequests = messages.Select(message => new WriteRequest
                {
                    DeleteRequest = new DeleteRequest
                    {
                        Key = new Dictionary<string, AttributeValue>
                        {
                            { "UserId", new AttributeValue { S = userId } },
                            { "Timestamp", new AttributeValue { S = message.Timestamp } }
                        }
                    }
                }).ToList();

                var batchRequest = new BatchWriteItemRequest
                {
                    RequestItems = new Dictionary<string, List<WriteRequest>>
                    {
                        { tableName, writeRequests }
                    }
                };
                
                await _dynamoDbClient.BatchWriteItemAsync(batchRequest);

                return Ok(new { message = $"Successfully deleted {messages.Count} messages from session {sessionId}" });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Failed to delete chat session", error = ex.Message });
            }
        }

        private async IAsyncEnumerable<string> InvokeBedrockStream(List<ChatMessage> messages, string? documentContext, [EnumeratorCancellation] CancellationToken cancellationToken)
        {
            var modelId = _configuration["Bedrock:ModelId"] ?? "apac.anthropic.claude-3-5-sonnet-20241022-v2:0";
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
            Console.WriteLine($"[DEBUG] Starting to poll for documentId: {documentId}");
            var tableName = _configuration["DynamoDB:TableName"] ?? "medpal-documents";
            
            var pollingTimeout = TimeSpan.FromSeconds(60);
            var pollingInterval = TimeSpan.FromSeconds(3);
            var stopwatch = System.Diagnostics.Stopwatch.StartNew();

            while (stopwatch.Elapsed < pollingTimeout)
            {
                var getItemRequest = new GetItemRequest
                {
                    TableName = tableName,
                    Key = new Dictionary<string, AttributeValue>
                    {
                        { "documentId", new AttributeValue { S = documentId } }
                    }
                };

                var response = await _dynamoDbClient.GetItemAsync(getItemRequest);

                if (response.Item != null && response.Item.Count > 0)
                {
                    if (response.Item.TryGetValue("status", out var statusAttr))
                    {
                        Console.WriteLine($"[DEBUG] Polling... Current status for {documentId} is {statusAttr.S}");
                        switch (statusAttr.S)
                        {
                            case "READY":
                                if (response.Item.TryGetValue("extractedText", out var textAttr) && textAttr.S != null)
                                {
                                    Console.WriteLine($"[DEBUG] Document {documentId} is READY. Returning extracted text.");
                                    return textAttr.S;
                                }
                                return "Error: Document is ready but the extracted text is missing.";

                            case "PROCESSING":
                                // Continue polling
                                break;

                            case "FAILED":
                            case "FAILED_SIZE_LIMIT":
                                return "Error: The processing of the document has failed.";
                            
                            default:
                                return "Error: The document is in an unknown state.";
                        }
                    }
                }
                // If item is not found yet, continue polling as it might be in the process of being created.

                await Task.Delay(pollingInterval);
            }

            return "Error: Timed out waiting for the document to be processed. Please try again later.";
        }

        private async Task<List<ChatMessage>> GetMessagesForSession(string userId, string sessionId)
        {
            var tableName = _configuration["DynamoDB:ChatTableName"] ?? "medpal-chat";
            var queryRequest = new QueryRequest
            {
                TableName = tableName,
                KeyConditionExpression = "UserId = :v_userId",
                FilterExpression = "SessionId = :v_sessionId",
                ExpressionAttributeValues = new Dictionary<string, AttributeValue>
                {
                    { ":v_userId", new AttributeValue { S = userId } },
                    { ":v_sessionId", new AttributeValue { S = sessionId } }
                }
            };
            var queryResponse = await _dynamoDbClient.QueryAsync(queryRequest);
            return queryResponse.Items.Select(ParseChatMessage).OrderBy(m => m.Timestamp).ToList();
        }

        private async Task<ChatMessage> SaveMessage(string userId, string sessionId, string sender, string messageText, string? documentId = null)
        {
            var tableName = _configuration["DynamoDB:ChatTableName"] ?? "medpal-chat";
            // Use a more precise timestamp to avoid collisions
            var timestamp = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffffffZ");
            var message = new ChatMessage(userId, timestamp, sessionId, Guid.NewGuid().ToString(), sender, messageText, documentId);

            var item = new Dictionary<string, AttributeValue>
            {
                { "UserId", new AttributeValue { S = message.UserId } },
                { "Timestamp", new AttributeValue { S = message.Timestamp } },
                { "SessionId", new AttributeValue { S = message.SessionId } },
                { "MessageId", new AttributeValue { S = message.MessageId } },
                { "Sender", new AttributeValue { S = message.Sender } },
                { "Message", new AttributeValue { S = message.Message } }
            };

            if (!string.IsNullOrEmpty(documentId))
            {
                item.Add("DocumentId", new AttributeValue { S = documentId });
            }

            var putItemRequest = new PutItemRequest { TableName = tableName, Item = item };
            await _dynamoDbClient.PutItemAsync(putItemRequest);
            return message;
        }

        private ChatMessage ParseChatMessage(Dictionary<string, AttributeValue> item)
        {
            return new ChatMessage(
                item["UserId"].S,
                item["Timestamp"].S,
                item["SessionId"].S,
                item["MessageId"].S,
                item["Sender"].S,
                item["Message"].S,
                item.ContainsKey("DocumentId") ? item["DocumentId"].S : null
            );
        }
    }
}
