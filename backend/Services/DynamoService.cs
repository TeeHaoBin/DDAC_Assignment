using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Amazon.DynamoDBv2;
using Amazon.DynamoDBv2.DocumentModel;

public class DynamoService
{
    private readonly Table _table;

    public DynamoService(IAmazonDynamoDB dynamo, IConfiguration config)
    {
        var tableName = config["DynamoDB:TableName"] ?? "MedPalDocuments";
        // TableBuilder constructor: (IAmazonDynamoDB, string)
        var builder = new TableBuilder(dynamo, tableName);
        _table = builder.Build();
    }

    // Called from S3Controller: Save a simple file record
    public async Task SaveFileRecordAsync(string userId, string fileName, string s3Key)
    {
        var documentId = Guid.NewGuid().ToString();

        var doc = new Document
        {
            ["UserId"] = userId,
            ["DocumentId"] = documentId,
            ["FileName"] = fileName,
            ["S3Key"] = s3Key,
            ["UploadedAt"] = DateTime.UtcNow.ToString("o")
        };

        await _table.PutItemAsync(doc);
    }

    public async Task SaveDocumentAsync(DocumentRecord record)
    {
        var doc = new Document
        {
            ["UserId"] = record.UserId,
            ["DocumentId"] = record.DocumentId,
            ["FileName"] = record.FileName,
            ["S3Key"] = record.S3Key,
            ["UploadedAt"] = record.UploadedAt.ToString("o")
        };

        await _table.PutItemAsync(doc);
    }

    // List by userId -> returns list of DocumentRecord
    public async Task<List<DocumentRecord>> ListUserRecordsAsync(string userId)
    {
        var filter = new QueryFilter("UserId", QueryOperator.Equal, userId);
        var search = _table.Query(filter);

        var results = new List<DocumentRecord>();

        while (!search.IsDone)
        {
            var page = await search.GetNextSetAsync();
            foreach (var d in page)
            {
                // safe mapping (check keys)
                results.Add(new DocumentRecord
                {
                    UserId = d.TryGetValue("UserId", out var u) ? u.AsString() : "",
                    DocumentId = d.TryGetValue("DocumentId", out var id) ? id.AsString() : "",
                    FileName = d.TryGetValue("FileName", out var fn) ? fn.AsString() : "",
                    S3Key = d.TryGetValue("S3Key", out var k) ? k.AsString() : "",
                    UploadedAt = d.TryGetValue("UploadedAt", out var up) ? DateTime.Parse(up.AsString()) : DateTime.UtcNow
                });
            }
        }

        return results;
    }

    // Delete doc by (userId, documentId) - assumes those are the table's PK + SK
    public async Task DeleteDocumentAsync(string userId, string documentId)
    {
        await _table.DeleteItemAsync(userId, documentId);
    }
}
