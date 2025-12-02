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

        private string? GetUserSub() => HttpContext.Items["UserSub"]?.ToString();

        [HttpPost("upload")]
        public async Task<IActionResult> Upload([FromForm] IFormFile file)
        {
            var sub = GetUserSub();
            if (sub == null) return Unauthorized("Missing token");

            using var stream = file.OpenReadStream();

            await _s3.UploadStreamAsync(sub, file.FileName, stream, file.ContentType);

            var s3Key = $"{sub}/{file.FileName}";

            await _dynamo.SaveFileRecordAsync(sub, file.FileName, s3Key);

            return Ok(new { message = "uploaded", key = s3Key });
        }


        [HttpGet("list")]
        public async Task<IActionResult> List()
        {
            var sub = GetUserSub();
            if (sub == null) return Unauthorized("Missing token");

            var keys = await _s3.ListUserFilesAsync(sub);
            var records = await _dynamo.ListUserRecordsAsync(sub);
            return Ok(new { keys, records });
        }
    }
}
