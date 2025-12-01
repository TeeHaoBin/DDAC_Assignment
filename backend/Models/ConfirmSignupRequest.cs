namespace MedPal.Api.Models
{
    public class ConfirmSignupRequest
    {
        public string Email { get; set; } = "";
        public string Code { get; set; } = "";
    }
}
