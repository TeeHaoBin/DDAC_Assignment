namespace MedPal.Api.Services
{
    public class AwsCognitoOptions
    {
        public string Region { get; set; } = "ap-southeast-1";
        public string UserPoolId { get; set; } = "";
        public string ClientId { get; set; } = "";
    }
}
