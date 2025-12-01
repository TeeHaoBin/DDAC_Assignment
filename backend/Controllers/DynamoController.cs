using Amazon.DynamoDBv2;
using Amazon.DynamoDBv2.Model;
using Microsoft.AspNetCore.Mvc;

namespace MedPal.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class DynamoController : ControllerBase
    {
        private readonly IAmazonDynamoDB _db;
        private readonly string _tableName = "YOUR_DYNAMO_TABLE";

        public DynamoController(IAmazonDynamoDB db)
        {
            _db = db;
        }

        private string? GetUserSub()
        {
            return HttpContext.Items["UserSub"]?.ToString();
        }

        [HttpPost("save")]
        public async Task<IActionResult> Save([FromBody] Dictionary<string, string> data)
        {
            var sub = GetUserSub();
            if (sub == null) return Unauthorized();

            var item = new Dictionary<string, AttributeValue>
            {
                ["UserId"] = new AttributeValue { S = sub },
                ["ItemId"] = new AttributeValue { S = Guid.NewGuid().ToString() }
            };

            foreach (var field in data)
            {
                item[field.Key] = new AttributeValue { S = field.Value };
            }

            var request = new PutItemRequest
            {
                TableName = _tableName,
                Item = item
            };

            await _db.PutItemAsync(request);
            return Ok("Saved");
        }

        [HttpGet("list")]
        public async Task<IActionResult> List()
        {
            var sub = GetUserSub();
            if (sub == null) return Unauthorized();

            var request = new QueryRequest
            {
                TableName = _tableName,
                KeyConditionExpression = "UserId = :uid",
                ExpressionAttributeValues =
                {
                    [":uid"] = new AttributeValue { S = sub }
                }
            };

            var result = await _db.QueryAsync(request);

            return Ok(result.Items);
        }
    }
}
