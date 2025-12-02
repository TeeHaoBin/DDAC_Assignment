using Amazon.S3;
using Amazon.S3.Model;

public class UserS3Service
{
    private readonly IAmazonS3 _s3;
    private readonly string bucket = "medpal-userdata";

    public UserS3Service(IAmazonS3 s3)
    {
        _s3 = s3;
    }

    public async Task UploadAsync(string sub, IFormFile file)
    {
        var key = $"users/{sub}/{file.FileName}";

        using var stream = file.OpenReadStream();

        var request = new PutObjectRequest
        {
            BucketName = bucket,
            Key = key,
            InputStream = stream
        };

        await _s3.PutObjectAsync(request);
    }
}
