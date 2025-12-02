using Amazon.DynamoDBv2;
using Amazon.DynamoDBv2.DocumentModel;

public class DynamoDbDocumentService
{
    private readonly Table _table;

    public DynamoDbDocumentService(IAmazonDynamoDB dynamo)
    {
        var builder = new TableBuilder(dynamo, "MedPalDocuments");
        _table = builder.Build();
    }

    public async Task<DocumentRecord?> GetAsync(string userId, string documentId)
    {
        var doc = await _table.GetItemAsync(userId, documentId);

        if (doc == null) return null;

        return new DocumentRecord
        {
            UserId = doc["UserId"],
            DocumentId = doc["DocumentId"],
            FileName = doc["FileName"],
            S3Key = doc["S3Key"],
            UploadedAt = DateTime.Parse(doc["UploadedAt"])
        };
    }
}
