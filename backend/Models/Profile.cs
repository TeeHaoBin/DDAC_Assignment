using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Backend.Models
{
    [Table("profiles")]
    public class Profile
    {
        [Key]
        [Column("id")]
        public string Id { get; set; } = Guid.NewGuid().ToString();

        // Ensure this column exists in the DB (see SQL below)
        [Column("userId")]
        public string UserId { get; set; } = string.Empty;

        [Column("name")]
        public string Name { get; set; } = string.Empty;

        [Column("email")]
        public string Email { get; set; } = string.Empty;

        [Column("phone")]
        public string Phone { get; set; } = string.Empty;

        [Column("dateOfBirth", TypeName = "date")]
        public DateTime? DateOfBirth { get; set; }

        [Column("location")]
        public string Location { get; set; } = string.Empty;

        [Column("emergencyContact")]
        public string EmergencyContact { get; set; } = string.Empty;

        [Column("bloodType")]
        public string BloodType { get; set; } = string.Empty;

        [Column("allergies", TypeName = "text")]
        public string Allergies { get; set; } = string.Empty;

        [Column("medications", TypeName = "text")]
        public string Medications { get; set; } = string.Empty;

        [Column("conditions", TypeName = "text")]
        public string Conditions { get; set; } = string.Empty;

        [Column("createdAt")]
        public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

        [Column("updatedAt")]
        public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    }
}