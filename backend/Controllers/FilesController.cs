using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.AspNetCore.Mvc;
using System.Linq;


[ApiController]
[Route("api/[controller]")]
public class FilesController : ControllerBase
{
    private readonly IAmazonS3 _s3Client;
    // IMPORTANT: Use your new v2 bucket name
    private readonly string _bucketName = "medpal-uploads-v2"; 

    public FilesController(IAmazonS3 s3Client)
    {
        _s3Client = s3Client;
    }

    [HttpPost("upload")]
    public async Task<IActionResult> UploadFile([FromForm] IFormFile file)
    {
        if (file == null || file.Length == 0)
        {
            return BadRequest("No file uploaded.");
        }

        var userId = "unauthenticated-user"; 
        var fileKey = $"uploads/{userId}/{Guid.NewGuid()}-{file.FileName}";

        try
        {
            using (var stream = file.OpenReadStream())
            {
                var putRequest = new PutObjectRequest
                {
                    BucketName = _bucketName,
                    Key = fileKey,
                    InputStream = stream,
                    ContentType = file.ContentType
                };

                await _s3Client.PutObjectAsync(putRequest);
            }

            var documentId = fileKey.Split('/').Last();
            
            // ADD THIS - Return the actual filename and file type
            return Ok(new { 
                message = "File uploaded successfully, processing has started.", 
                fileKey, 
                documentId,
                fileName = file.FileName,  // ADD THIS
                fileType = file.ContentType // ADD THIS
            });
        }
        catch (Exception e)
        {
            return StatusCode(500, $"Backend error: {e.Message}");
        }
    }

    [HttpGet("view/{documentId}")]
    public async Task<IActionResult> ViewDocument(string documentId)
    {
        try
        {
            var userId = "unauthenticated-user";
            
            // Find the file in S3 by searching for the documentId in the key
            var listRequest = new ListObjectsV2Request
            {
                BucketName = _bucketName,
                Prefix = $"uploads/{userId}/"
            };

            var listResponse = await _s3Client.ListObjectsV2Async(listRequest);
            
            // Find the object that matches the documentId
            var s3Object = listResponse.S3Objects.FirstOrDefault(obj => obj.Key.Contains(documentId));
            
            if (s3Object == null)
            {
                return NotFound("Document not found");
            }

            var getRequest = new GetObjectRequest
            {
                BucketName = _bucketName,
                Key = s3Object.Key
            };

            var response = await _s3Client.GetObjectAsync(getRequest);

            // Set appropriate content type
            var contentType = response.Headers.ContentType ?? "application/octet-stream";
            
            return File(response.ResponseStream, contentType);
        }
        catch (Exception e)
        {
            return StatusCode(500, $"Error retrieving document: {e.Message}");
        }
    }


}
