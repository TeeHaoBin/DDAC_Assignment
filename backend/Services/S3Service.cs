using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Amazon.S3;
using Amazon.S3.Model;

public class S3Service
{
    private readonly IAmazonS3 _s3;
    private readonly string _bucket;

    public S3Service(IAmazonS3 s3, IConfiguration config)
    {
        _s3 = s3;
        _bucket = config["S3:BucketName"] ?? throw new ArgumentNullException("S3:BucketName", "Please set S3:BucketName in appsettings.json");
    }

    public async Task UploadStreamAsync(string userSub, string fileName, Stream stream, string contentType)
    {
        var key = $"{userSub}/{fileName}";

        var put = new PutObjectRequest
        {
            BucketName = _bucket,
            Key = key,
            InputStream = stream,
            ContentType = contentType
        };

        await _s3.PutObjectAsync(put);
    }

    public async Task<List<string>> ListUserFilesAsync(string userSub)
    {
        var req = new ListObjectsV2Request { BucketName = _bucket, Prefix = $"{userSub}/" };
        var resp = await _s3.ListObjectsV2Async(req);
        return resp.S3Objects.Select(o => o.Key).ToList();
    }

    public string GetPresignedUrl(string key, TimeSpan expires)
    {
        var request = new GetPreSignedUrlRequest
        {
            BucketName = _bucket,
            Key = key,
            Expires = DateTime.UtcNow.Add(expires)
        };
        return _s3.GetPreSignedURL(request);
    }

    public async Task DeleteFileAsync(string key)
    {
        await _s3.DeleteObjectAsync(new DeleteObjectRequest
        {
            BucketName = _bucket,
            Key = key
        });
    }
}
