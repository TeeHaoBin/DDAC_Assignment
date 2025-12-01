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
            // Validate request body
            if (dto == null)
            {
                return BadRequest(new { error = "Request body is required" });
            }

            if (string.IsNullOrEmpty(dto.Email) || string.IsNullOrEmpty(dto.Password))
            {
                return BadRequest(new { error = "Email and password are required" });
            }

            // Validate Cognito service
            if (_cognito == null)
            {
                return StatusCode(500, new { error = "Cognito service is not initialized. Check AWS credentials and configuration." });
            }

            // Validate configuration
            var userPoolId = _config["Cognito:UserPoolId"];
            var clientId = _config["Cognito:ClientId"];

            if (string.IsNullOrEmpty(userPoolId))
            {
                return StatusCode(500, new { error = "Cognito UserPoolId is not configured" });
            }

            if (string.IsNullOrEmpty(clientId))
            {
                return StatusCode(500, new { error = "Cognito ClientId is not configured" });
            }

            var request = new AdminInitiateAuthRequest
            {
                UserPoolId = userPoolId,
                ClientId = clientId,
                AuthFlow = AuthFlowType.ADMIN_USER_PASSWORD_AUTH,
                AuthParameters = new Dictionary<string, string>
                {
                    ["USERNAME"] = dto.Email,
                    ["PASSWORD"] = dto.Password
                }
            };

            try
            {
                var response = await _cognito.AdminInitiateAuthAsync(request);

                if (response?.AuthenticationResult == null)
                {
                    return Unauthorized(new { error = "Authentication failed - no result returned" });
                }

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
        public required string Email { get; set; }
        public required string Password { get; set; }
    }

    public class ConfirmRequest
    {
        public required string Email { get; set; }
        public required string Code { get; set; }
    }

    public class LoginRequest
    {
        public required string Email { get; set; }
        public required string Password { get; set; }
    }
}
