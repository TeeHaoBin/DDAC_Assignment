using Amazon.S3;
using Amazon.S3.Transfer;

public class S3UploadService
{
    private readonly IAmazonS3 _s3;
    private readonly string _bucket;

    public S3UploadService(IAmazonS3 s3, IConfiguration config)
    {
        _s3 = s3;
        _bucket = config["S3:BucketName"] ?? throw new Exception("S3 bucket not configured.");
    }

    public async Task<string> UploadFileAsync(IFormFile file, string keyPrefix)
    {
        var key = $"{keyPrefix}/{Guid.NewGuid()}_{file.FileName}";

        using var stream = file.OpenReadStream();
        var upload = new TransferUtility(_s3);

        await upload.UploadAsync(stream, _bucket, key);

        return key;
    }
}
