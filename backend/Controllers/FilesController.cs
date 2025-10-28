using Amazon.DynamoDBv2;
using Amazon.DynamoDBv2.Model;
using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.AspNetCore.Mvc;
using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;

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
                var fileExtension = Path.GetExtension(fileName);
                var key = $"uploads/{Guid.NewGuid()}{fileExtension}";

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
                var documentType = request.FileType.Contains("pdf") ? "pdf" : "image";
                var extractedText = $"This is mock extracted text for the document {request.FileName}.";

                var bucketName = _configuration["S3:BucketName"] ?? "medpal-uploads";
                var region = _configuration["AWS:Region"] ?? "ap-southeast-1";
                var fileUrl = $"https://{bucketName}.s3.{region}.amazonaws.com/{request.S3Key}";

                var documentId = Guid.NewGuid().ToString();
                var item = new Dictionary<string, AttributeValue>
                {
                    { "documentId", new AttributeValue { S = documentId } },
                    { "fileName", new AttributeValue { S = request.FileName } },
                    { "fileUrl", new AttributeValue { S = fileUrl } },
                    { "extractedText", new AttributeValue { S = extractedText } },
                    { "uploadedAt", new AttributeValue { S = DateTime.UtcNow.ToString("o") } },
                    { "s3Key", new AttributeValue { S = request.S3Key } },
                    { "documentType", new AttributeValue { S = documentType } }
                };

                var tableName = _configuration["DynamoDB:TableName"] ?? "medpal-documents";
                var putItemRequest = new PutItemRequest
                {
                    TableName = tableName,
                    Item = item
                };

                await _dynamoDbClient.PutItemAsync(putItemRequest);

                return Ok(new { documentId, message = "File processed and metadata saved successfully." });
            }
            catch (Exception ex)
            {
                return StatusCode(500, new { message = "An error occurred while processing the file.", error = ex.Message });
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
    }
}