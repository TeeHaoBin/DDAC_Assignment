using Amazon.DynamoDBv2;
using Amazon.DynamoDBv2.Model;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.AspNetCore.Mvc;
using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using System.Text.RegularExpressions;

namespace MedPal.Api.Controllers
{
    public record ProcessUploadRequest(string S3Key, string FileName, string FileType);

    [ApiController]
    [Route("api/[controller]")]
    public class FilesController : ControllerBase
    {
        private readonly IAmazonS3 _s3Client;
        private readonly IAmazonDynamoDB _dynamoDbClient;
        private readonly IConfiguration _configuration;

        public FilesController(IAmazonS3 s3Client, IAmazonDynamoDB dynamoDbClient, IConfiguration configuration)
        {
            _s3Client = s3Client;
            _dynamoDbClient = dynamoDbClient;
            _configuration = configuration;
        }

        [HttpGet("upload-url")]
        public IActionResult GetUploadUrl(string fileName, string fileType)
        {
            if (string.IsNullOrEmpty(fileName) || string.IsNullOrEmpty(fileType))
            {
                return BadRequest(new { message = "fileName and fileType are required." });
            }

            try
            {
                var bucketName = _configuration["S3:BucketName"] ?? "medpal-uploads";

                // Sanitize original filename (remove path parts, unsafe chars)
                var originalName = Path.GetFileName(fileName) ?? "file";
                var fileExtension = Path.GetExtension(originalName);
                var nameWithoutExt = Path.GetFileNameWithoutExtension(originalName);

                // Replace any characters that are not alphanumeric, hyphen or underscore with '-'
                var sanitized = Regex.Replace(nameWithoutExt.ToLowerInvariant(), @"[^a-z0-9_\-\.]", "-");

                // Trim to a reasonable length to avoid overly long S3 keys
                if (sanitized.Length > 100)
                {
                    sanitized = sanitized.Substring(0, 100);
                }

                // Build a unique key that preserves the original (sanitized) name for readability,
                // but appends a timestamp + GUID to avoid collisions
                var timestamp = DateTime.UtcNow.ToString("yyyyMMddHHmmss");
                var key = $"uploads/{timestamp}_{sanitized}_{Guid.NewGuid()}{fileExtension}";

                var request = new GetPreSignedUrlRequest
                {
                    BucketName = bucketName,
                    Key = key,
                    Verb = HttpVerb.PUT,
                    Expires = DateTime.UtcNow.AddHours(1),
                    ContentType = fileType
                };

                var url = _s3Client.GetPreSignedURL(request);

                return Ok(new { uploadUrl = url, key });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "An error occurred while generating the upload URL.", error = ex.Message });
            }
        }

        [HttpPost("process-upload")]
        public async Task<IActionResult> ProcessUploadedFile([FromBody] ProcessUploadRequest request)
        {
            try
            {
                var bucketName = _configuration["S3:BucketName"] ?? "medpal-uploads";
                var region = _configuration["AWS:Region"] ?? "ap-southeast-1";

                // Construct public URL for the uploaded file
                var fileUrl = $"https://{bucketName}.s3.{region}.amazonaws.com/{request.S3Key}";

                // For tracking purposes
                var documentId = Guid.NewGuid().ToString();
                var item = new Dictionary<string, AttributeValue>
                {
                    { "documentId", new AttributeValue { S = documentId } },
                    { "fileName", new AttributeValue { S = request.FileName } },
                    { "fileUrl", new AttributeValue { S = fileUrl } },
                    { "uploadedAt", new AttributeValue { S = DateTime.UtcNow.ToString("o") } },
                    { "s3Key", new AttributeValue { S = request.S3Key } },
                    { "status", new AttributeValue { S = "PROCESSING" } }  // Let Lambda + Textract update later
                };

                var tableName = _configuration["DynamoDB:TableName"] ?? "MedPalDocuments";
                var putItemRequest = new PutItemRequest
                {
                    TableName = tableName,
                    Item = item
                };

                await _dynamoDbClient.PutItemAsync(putItemRequest);

                // Return the file metadata to frontend
                return Ok(new
                {
                    documentId,
                    message = "File metadata saved. Textract processing will occur automatically.",
                    fileUrl
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new
                {
                    message = "An error occurred while processing the file.",
                    error = ex.Message
                });
            }
        }

        [HttpGet("file-access-url")]
        public IActionResult GetFileAccessUrl(string s3Key)
        {
            if (string.IsNullOrEmpty(s3Key))
            {
                return BadRequest(new { message = "s3Key is required." });
            }

            try
            {
                var bucketName = _configuration["S3:BucketName"] ?? "medpal-uploads";
                var request = new GetPreSignedUrlRequest
                {
                    BucketName = bucketName,
                    Key = s3Key,
                    Verb = HttpVerb.GET,
                    Expires = DateTime.UtcNow.AddHours(1)
                };

                var url = _s3Client.GetPreSignedURL(request);

                return Ok(new { url });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "An error occurred while generating the file access URL.", error = ex.Message });
            }
        }

        [HttpGet("documents")]
        public async Task<IActionResult> GetAllDocuments()
        {
            try
            {
                var tableName = _configuration["DynamoDB:TableName"] ?? "MedPalDocuments";

                var request = new ScanRequest
                {
                    TableName = tableName
                };

                var response = await _dynamoDbClient.ScanAsync(request);

                var documents = new List<object>();
                foreach (var item in response.Items)
                {
                    item.TryGetValue("documentId", out var docIdAttr);
                    item.TryGetValue("fileName", out var fileNameAttr);
                    item.TryGetValue("fileUrl", out var fileUrlAttr);
                    item.TryGetValue("extractedText", out var extractedTextAttr);
                    item.TryGetValue("uploadedAt", out var uploadedAtAttr);
                    item.TryGetValue("documentType", out var docTypeAttr);

                    documents.Add(new
                    {
                        DocumentId = docIdAttr?.S ?? "",
                        FileName = fileNameAttr?.S ?? "",
                        FileUrl = fileUrlAttr?.S ?? "",
                        ExtractedText = extractedTextAttr?.S ?? "",
                        UploadedAt = uploadedAtAttr?.S ?? "",
                        DocumentType = docTypeAttr?.S ?? ""
                    });
                }

                return Ok(documents);
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Failed to fetch documents", error = ex.Message });
            }
        }

        [HttpGet("document-text")]
        public async Task<IActionResult> GetDocumentText(string documentId)
        {
            if (string.IsNullOrEmpty(documentId))
            {
                return BadRequest(new { message = "documentId is required." });
            }

            try
            {
                // Get document record from DynamoDB
                var tableName = _configuration["DynamoDB:TableName"] ?? "MedPalDocuments";
                var getItemRequest = new GetItemRequest
                {
                    TableName = tableName,
                    Key = new Dictionary<string, AttributeValue>
                    {
                        { "documentId", new AttributeValue { S = documentId } }
                    }
                };

                var response = await _dynamoDbClient.GetItemAsync(getItemRequest);
                if (response.Item == null)
                {
                    return NotFound(new { message = "Document not found." });
                }

                // Prefer explicit processedTextPath written by Lambda
                string processedKey = null;
                if (response.Item.ContainsKey("processedTextPath"))
                {
                    processedKey = response.Item["processedTextPath"].S;
                }
                else if (response.Item.ContainsKey("s3Key"))
                {
                    // Fallback: derive processed key from original upload key.
                    // Assumes Lambda writes processed text to "processed-text/" with same filename (or .json)
                    var originalKey = response.Item["s3Key"].S;
                    if (!string.IsNullOrEmpty(originalKey))
                    {
                        var candidate = originalKey.StartsWith("uploads/") ? $"processed-text/{originalKey.Substring("uploads/".Length)}" : $"processed-text/{originalKey}";
                        // Prefer .json for processed text; if original had extension, replace it with .json
                        var ext = Path.GetExtension(candidate);
                        if (!string.IsNullOrEmpty(ext))
                        {
                            candidate = Path.ChangeExtension(candidate, ".json");
                        }
                        processedKey = candidate;
                    }
                }

                if (string.IsNullOrEmpty(processedKey))
                {
                    return NotFound(new { message = "Document not processed yet or processed text path not available." });
                }

                var bucketName = _configuration["S3:BucketName"] ?? "medpal-uploads";

                // Generate a pre-signed URL to read the extracted text
                var request = new GetPreSignedUrlRequest
                {
                    BucketName = bucketName,
                    Key = processedKey,
                    Verb = HttpVerb.GET,
                    Expires = DateTime.UtcNow.AddMinutes(15)
                };

                var url = _s3Client.GetPreSignedURL(request);

                return Ok(new
                {
                    documentId,
                    status = response.Item.ContainsKey("status") ? response.Item["status"].S : "UNKNOWN",
                    processedTextUrl = url,
                    processedKey
                });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "Failed to fetch document text.", error = ex.Message });
            }
        }

    }

}