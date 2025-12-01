using Amazon.DynamoDBv2;
using Amazon.DynamoDBv2.Model;

public class UserDynamoService
{
    private readonly IAmazonDynamoDB _dynamo;
    private readonly string table = "MedPalUserData";

    public UserDynamoService(IAmazonDynamoDB dynamo)
    {
        _dynamo = dynamo;
    }

    public async Task SaveRecordAsync(string sub, string fileName)
    {
        var item = new Dictionary<string, AttributeValue>
        {
            ["UserId"] = new AttributeValue(sub),
            ["FileName"] = new AttributeValue(fileName),
            ["Timestamp"] = new AttributeValue(DateTime.UtcNow.ToString("o"))
        };

        await _dynamo.PutItemAsync(new PutItemRequest
        {
            TableName = table,
            Item = item
        });
    }
}
