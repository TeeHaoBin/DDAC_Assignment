using Microsoft.AspNetCore.Mvc;

[ApiController]
[Route("api/[controller]")]
public class DocumentController : ControllerBase
{
    private readonly S3Service _s3;
    private readonly DynamoService _dynamo;

    public DocumentController(S3Service s3, DynamoService dynamo)
    {
        _s3 = s3;
        _dynamo = dynamo;
    }

    // ----------------------------------------
    // UPLOAD FILE
    // ----------------------------------------
    [HttpPost("upload")]
    public async Task<IActionResult> Upload([FromForm] IFormFile file)
    {
        var userSub = HttpContext.Items["UserSub"]?.ToString();
        if (userSub == null)
            return Unauthorized(new { error = "Missing or invalid token" });

        if (file == null)
            return BadRequest(new { error = "File is required" });

        var documentId = Guid.NewGuid().ToString();
        var fileName = $"{documentId}_{file.FileName}";
        var s3Key = $"{userSub}/{fileName}";

        using var stream = file.OpenReadStream();
        await _s3.UploadStreamAsync(userSub, fileName, stream, file.ContentType);

        var record = new DocumentRecord
        {
            UserId = userSub,
            DocumentId = documentId,
            FileName = file.FileName,
            S3Key = s3Key,
            UploadedAt = DateTime.UtcNow
        };

        await _dynamo.SaveDocumentAsync(record);

        return Ok(new { message = "Upload successful", record });
    }

    // ----------------------------------------
    // LIST FILES
    // ----------------------------------------
    [HttpGet("list")]
    public async Task<IActionResult> ListDocuments()
    {
        var userSub = HttpContext.Items["UserSub"]?.ToString();
        if (userSub == null)
            return Unauthorized();

        var items = await _dynamo.ListUserRecordsAsync(userSub);

        return Ok(items);
    }

    // ----------------------------------------
    // GET PRESIGNED URL
    // ----------------------------------------
    [HttpGet("download")]
    public IActionResult Download([FromQuery] string key)
    {
        var url = _s3.GetPresignedUrl(key, TimeSpan.FromMinutes(10));
        return Ok(new { url });
    }

    // ----------------------------------------
    // DELETE DOCUMENT
    // ----------------------------------------
    [HttpDelete("{documentId}")]
    public async Task<IActionResult> DeleteDocument(string documentId)
    {
        var userSub = HttpContext.Items["UserSub"]?.ToString();
        if (userSub == null)
            return Unauthorized();

        string key = $"{userSub}/{documentId}_";

        // 1. DELETE FROM S3 (search for file starting with docId)
        // Because filename stored: "{documentId}_{originalName}"
        var files = await _s3.ListUserFilesAsync(userSub);
        var fileKey = files.FirstOrDefault(f => f.StartsWith($"{userSub}/{documentId}_"));

        if (fileKey != null)
            await _s3.DeleteFileAsync(fileKey);

        // 2. DELETE FROM DynamoDB
        await _dynamo.DeleteDocumentAsync(userSub, documentId);

        return Ok(new { message = "Document deleted successfully" });
    }
}
