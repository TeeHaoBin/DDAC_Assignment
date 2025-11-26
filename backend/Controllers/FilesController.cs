using Amazon.S3;
using Amazon.S3.Model;
using Microsoft.AspNetCore.Mvc;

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

        // This is the placeholder until Cognito is integrated
        var userId = "unauthenticated-user"; 

        // This key structure MUST match what your Lambda expects: 'uploads/...'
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

            // This successful response tells the frontend it worked.
            var documentId = fileKey.Split('/').Last();
            return Ok(new { message = "File uploaded successfully, processing has started.", fileKey, documentId });
        }
        catch (Exception e)
        {
            return StatusCode(500, $"Backend error: {e.Message}");
        }
    }
}
