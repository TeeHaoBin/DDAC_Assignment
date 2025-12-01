using System;

public class DocumentRecord
{
    // Partition key
    public string UserId { get; set; } = string.Empty;

    // Sort key
    public string DocumentId { get; set; } = string.Empty;

    public string FileName { get; set; } = string.Empty;
    public string S3Key { get; set; } = string.Empty;
    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
}
