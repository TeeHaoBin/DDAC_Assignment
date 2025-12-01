using Microsoft.AspNetCore.Mvc;
using Amazon.CognitoIdentityProvider;
using Amazon.CognitoIdentityProvider.Model;

namespace MedPal.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class AuthController : ControllerBase
    {
        private readonly IAmazonCognitoIdentityProvider _cognito;
        private readonly IConfiguration _config;

        public AuthController(IAmazonCognitoIdentityProvider cognito, IConfiguration config)
        {
            _cognito = cognito;
            _config = config;
        }

        // ============================================================
        // 1. SIGNUP (EMAIL + PASSWORD)
        // ============================================================
        [HttpPost("signup")]
        public async Task<IActionResult> Signup([FromBody] SignupRequest dto)
        {
            var request = new SignUpRequest
            {
                ClientId = _config["Cognito:ClientId"],
                Username = dto.Email,
                Password = dto.Password,
                UserAttributes = new List<AttributeType>
                {
                    new AttributeType { Name = "email", Value = dto.Email }
                }
            };

            try
            {
                var response = await _cognito.SignUpAsync(request);

                return Ok(new
                {
                    message = "Signup successful. Please check your email for verification code.",
                    userConfirmed = response.UserConfirmed
                });
            }
            catch (Exception ex)
            {
                return BadRequest(new { error = ex.Message });
            }
        }

        // ============================================================
        // 2. CONFIRM SIGNUP (EMAIL CODE)
        // ============================================================
        [HttpPost("confirm")]
        public async Task<IActionResult> ConfirmEmail([FromBody] ConfirmRequest dto)
        {
            var request = new ConfirmSignUpRequest
            {
                ClientId = _config["Cognito:ClientId"],
                Username = dto.Email,
                ConfirmationCode = dto.Code
            };

            try
            {
                await _cognito.ConfirmSignUpAsync(request);
                return Ok(new { message = "Email confirmed. You can now login." });
            }
            catch (Exception ex)
            {
                return BadRequest(new { error = ex.Message });
            }
        }

        // ============================================================
        // 3. LOGIN (USERNAME + PASSWORD)
        // ============================================================
        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginRequest dto)
        {
            var request = new AdminInitiateAuthRequest
            {
                UserPoolId = _config["Cognito:UserPoolId"],
                ClientId = _config["Cognito:ClientId"],
                AuthFlow = AuthFlowType.ADMIN_USER_PASSWORD_AUTH,
                AuthParameters =
                {
                    ["USERNAME"] = dto.Email,
                    ["PASSWORD"] = dto.Password
                }
            };

            try
            {
                var response = await _cognito.AdminInitiateAuthAsync(request);

                return Ok(new
                {
                    idToken = response.AuthenticationResult.IdToken,
                    accessToken = response.AuthenticationResult.AccessToken,
                    refreshToken = response.AuthenticationResult.RefreshToken
                });
            }
            catch (Exception ex)
            {
                return Unauthorized(new { error = ex.Message });
            }
        }
    }

    // ============================================================
    // REQUEST MODELS
    // ============================================================

    public class SignupRequest
    {
        public string Email { get; set; }
        public string Password { get; set; }
    }

    public class ConfirmRequest
    {
        public string Email { get; set; }
        public string Code { get; set; }
    }

    public class LoginRequest
    {
        public string Email { get; set; }
        public string Password { get; set; }
    }
}
