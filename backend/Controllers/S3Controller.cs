using Microsoft.AspNetCore.Mvc;

namespace MedPal.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class S3Controller : ControllerBase
    {
        private readonly S3Service _s3;
        private readonly DynamoService _dynamo;

        public S3Controller(S3Service s3, DynamoService dynamo)
        {
            _s3 = s3;
            _dynamo = dynamo;
        }

        private string? GetUserId() => HttpContext.Items["UserId"]?.ToString();

        [HttpPost("upload")]
        public async Task<IActionResult> Upload([FromForm] IFormFile file)
        {
            var userId = GetUserId();
            if (userId == null) return Unauthorized("Missing token");

            using var stream = file.OpenReadStream();

            await _s3.UploadStreamAsync(userId, file.FileName, stream, file.ContentType);

            var s3Key = $"{userId}/{file.FileName}";

            await _dynamo.SaveFileRecordAsync(userId, file.FileName, s3Key);

            return Ok(new { message = "uploaded", key = s3Key });
        }


        [HttpGet("list")]
        public async Task<IActionResult> List()
        {
            var userId = GetUserId();
            if (userId == null) return Unauthorized("Missing token");

            var keys = await _s3.ListUserFilesAsync(userId);
            var records = await _dynamo.ListUserRecordsAsync(userId);
            return Ok(new { keys, records });
        }
    }
}
