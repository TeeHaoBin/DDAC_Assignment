using System;
using System.Linq;
using System.Threading.Tasks;
using Backend.Data;
using Backend.Models;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MedPal.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    public class ProfileController : ControllerBase
    {
        private readonly ProfileDbContext _db;

        public ProfileController(ProfileDbContext db)
        {
            _db = db;
        }

        private string? GetUserSub() => HttpContext.Items["UserSub"]?.ToString();

        // POST /api/Profile
        [HttpPost]
        public async Task<IActionResult> Create([FromBody] ProfileDto dto)
        {
            var userSub = GetUserSub();
            if (userSub == null)
                return Unauthorized(new { error = "Missing or invalid token" });

            var profile = new Profile
            {
                Id = Guid.NewGuid().ToString(),   // string PK to match varchar(50)
                UserId = userSub,
                Name = dto.Name ?? string.Empty,
                Email = dto.Email ?? string.Empty,
                Phone = dto.Phone ?? string.Empty,
                Location = dto.Location ?? string.Empty,
                EmergencyContact = dto.EmergencyContact ?? string.Empty,
                BloodType = dto.BloodType ?? string.Empty,
                Allergies = dto.Allergies ?? string.Empty,
                Medications = dto.Medications ?? string.Empty,
                Conditions = dto.Conditions ?? string.Empty,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };

            if (!string.IsNullOrWhiteSpace(dto.DateOfBirth) && DateTime.TryParse(dto.DateOfBirth, out var dob))
                profile.DateOfBirth = dob;

            _db.Profiles.Add(profile);
            await _db.SaveChangesAsync();

            return CreatedAtAction(nameof(GetById), new { id = profile.Id }, profile);
        }

        // PUT /api/Profile  -> update existing profile (id in body)
        [HttpPut]
        public async Task<IActionResult> Update([FromBody] ProfileDto dto)
        {
            var userSub = GetUserSub();
            if (userSub == null)
                return Unauthorized(new { error = "Missing or invalid token" });

            if (dto == null || string.IsNullOrWhiteSpace(dto.Id))
                return BadRequest(new { error = "Profile id is required for update." });

            var profile = await _db.Profiles.FirstOrDefaultAsync(p => p.Id == dto.Id && p.UserId == userSub);
            if (profile == null)
                return NotFound(new { error = "Profile not found" });

            // Apply updates (only simple full replace behavior)
            profile.Name = dto.Name ?? profile.Name;
            profile.Email = dto.Email ?? profile.Email;
            profile.Phone = dto.Phone ?? profile.Phone;
            profile.Location = dto.Location ?? profile.Location;
            profile.EmergencyContact = dto.EmergencyContact ?? profile.EmergencyContact;
            profile.BloodType = dto.BloodType ?? profile.BloodType;
            profile.Allergies = dto.Allergies ?? profile.Allergies;
            profile.Medications = dto.Medications ?? profile.Medications;
            profile.Conditions = dto.Conditions ?? profile.Conditions;

            if (!string.IsNullOrWhiteSpace(dto.DateOfBirth) && DateTime.TryParse(dto.DateOfBirth, out var dob))
                profile.DateOfBirth = dob;

            profile.UpdatedAt = DateTime.UtcNow;

            _db.Profiles.Update(profile);
            await _db.SaveChangesAsync();

            return Ok(profile);
        }

        // GET /api/Profile/{id}
        [HttpGet("{id}")]
        public async Task<IActionResult> GetById(string id)
        {
            var userSub = GetUserSub();
            if (userSub == null)
                return Unauthorized(new { error = "Missing or invalid token" });

            var profile = await _db.Profiles.FirstOrDefaultAsync(p => p.Id == id && p.UserId == userSub);
            if (profile == null) return NotFound();

            return Ok(profile);
        }

        // GET /api/Profile/me -> returns latest profile for current user
        [HttpGet("me")]
        public async Task<IActionResult> GetCurrentUserProfile()
        {
            var userSub = GetUserSub();
            if (userSub == null)
                return Unauthorized(new { error = "Missing or invalid token" });

            var profile = await _db.Profiles
                .Where(p => p.UserId == userSub)
                .OrderByDescending(p => p.UpdatedAt)
                .FirstOrDefaultAsync();

            if (profile == null) return NotFound();

            return Ok(profile);
        }

        // DTO used for incoming requests
        public class ProfileDto
        {
            public string? Id { get; set; } // added for update scenarios
            public string? Name { get; set; }
            public string? Email { get; set; }
            public string? Phone { get; set; }
            public string? DateOfBirth { get; set; }
            public string? Location { get; set; }
            public string? EmergencyContact { get; set; }
            public string? BloodType { get; set; }
            public string? Allergies { get; set; }
            public string? Medications { get; set; }
            public string? Conditions { get; set; }
        }
    }
}