"use client";

import { useEffect, useState } from "react";
import MedicalSidebarLayout from "@/components/layouts/MedicalSidebarLayout";
import { IconUser, IconEdit, IconLocation, IconShield } from "@tabler/icons-react";
import Image from "next/image";

type Profile = {
  id?: string;
  userId?: string;
  name: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  location: string;
  emergencyContact: string;
  bloodType: string;
  allergies: string;
  medications: string;
  conditions: string;
};

export default function ProfilePage() {
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [profileData, setProfileData] = useState<Profile>({
    name: "John Doe",
    email: "john.doe@example.com",
    phone: "+60 12-345 6789",
    dateOfBirth: "1990-05-15",
    location: "Kuala Lumpur, Malaysia",
    emergencyContact: "Jane Doe - +60 12-345 6788",
    bloodType: "O+",
    allergies: "Penicillin, Shellfish",
    medications: "None",
    conditions: "None",
  });

  // Accept both env names
  const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "";

  useEffect(() => {
    const controller = new AbortController();

    async function loadProfile() {
      setLoading(true);
      setMessage(null);

      try {
        const token = localStorage.getItem("cognito_token") ?? "";
        if (!apiBase) {
          setMessage("API base is not configured (NEXT_PUBLIC_API_BASE).");
          return;
        }

        const res = await fetch(`${apiBase}/api/Profile/me`, {
          method: "GET",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          signal: controller.signal,
        });

        if (res.status === 401) {
          setMessage("Not authenticated. Please sign in.");
          return;
        }

        if (!res.ok) {
          const text = await res.text();
          throw new Error(text || res.statusText);
        }

        const data = await res.json();
        const dob = data.dateOfBirth ? new Date(data.dateOfBirth).toISOString().slice(0, 10) : "";
        setProfileData({
          id: data.id,
          userId: data.userId,
          name: data.name ?? "",
          email: data.email ?? "",
          phone: data.phone ?? "",
          dateOfBirth: dob,
          location: data.location ?? "",
          emergencyContact: data.emergencyContact ?? "",
          bloodType: data.bloodType ?? "",
          allergies: data.allergies ?? "",
          medications: data.medications ?? "",
          conditions: data.conditions ?? "",
        });
      } catch (err: any) {
        if (err.name !== "AbortError") {
          console.error(err);
          setMessage("Failed to load profile: " + (err?.message ?? "unknown"));
        }
      } finally {
        setLoading(false);
      }
    }

    loadProfile();
    return () => controller.abort();
  }, [apiBase]);

  async function saveProfile() {
    setSaving(true);
    setMessage(null);

    try {
      const token = localStorage.getItem("cognito_token") ?? "";
      if (!apiBase) {
        setMessage("API base is not configured (NEXT_PUBLIC_API_BASE).");
        return;
      }

      // Decide between POST (create) and PUT (update)
      const isUpdate = !!profileData.id;
      const url = `${apiBase}/api/Profile`;
      const method = isUpdate ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          id: profileData.id, // include id for update (POST will ignore)
          name: profileData.name,
          email: profileData.email,
          phone: profileData.phone,
          dateOfBirth: profileData.dateOfBirth,
          location: profileData.location,
          emergencyContact: profileData.emergencyContact,
          bloodType: profileData.bloodType,
          allergies: profileData.allergies,
          medications: profileData.medications,
          conditions: profileData.conditions,
        }),
      });

      if (res.status === 401) {
        setMessage("Not authenticated. Please sign in.");
        return;
      }

      if (!res.ok) {
        const err = await res.text();
        throw new Error(err || res.statusText);
      }

      const updated = await res.json();
      setMessage(isUpdate ? "Profile updated successfully." : "Profile created successfully.");
      setIsEditing(false);

      if (updated) {
        const dob = updated.dateOfBirth ? new Date(updated.dateOfBirth).toISOString().slice(0, 10) : profileData.dateOfBirth;
        setProfileData((p) => ({ ...p, ...updated, dateOfBirth: dob }));
      }
    } catch (err: any) {
      console.error(err);
      setMessage("Failed to save profile: " + (err?.message ?? "unknown"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <MedicalSidebarLayout>
      {/* Header */}
      <div className="border-b border-gray-200 p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <IconUser className="w-6 h-6 text-blue-600" />
            <h1 className="text-2xl font-semibold text-gray-900">Profile</h1>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setIsEditing(!isEditing)}
              className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              <IconEdit className="w-4 h-4" />
              <span>{isEditing ? "Cancel" : "Edit Profile"}</span>
            </button>
            {isEditing && (
              <button
                onClick={saveProfile}
                disabled={saving}
                className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
              >
                {saving ? "Saving..." : "Save"}
              </button>
            )}
          </div>
        </div>
        <p className="text-gray-600 mt-1">Manage your personal and medical information</p>
        {loading && <p className="text-sm mt-2 text-gray-500">Loading profile...</p>}
        {message && <p className="text-sm mt-2 text-gray-700">{message}</p>}
      </div>

      {/* Page Body */}
      <div className="max-w-4xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Profile Card */}
          <div className="lg:col-span-1">
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <div className="text-center">
                <div className="relative inline-block">
                  <Image src="/MedPal.png" alt="Profile Picture" width={80} height={80} className="rounded-full mx-auto" />
                  {isEditing && (
                    <button className="absolute bottom-0 right-0 bg-blue-600 text-white rounded-full p-1 hover:bg-blue-700">
                      <IconEdit className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <h2 className="mt-4 text-xl font-semibold text-gray-900">{profileData.name}</h2>
                <p className="text-gray-600">{profileData.email}</p>
                <div className="mt-4 flex items-center justify-center space-x-4 text-sm text-gray-500">
                  <div className="flex items-center space-x-1">
                    <IconLocation className="w-4 h-4" />
                    <span>KL, Malaysia</span>
                  </div>
                  <div className="flex items-center space-x-1">
                    <IconShield className="w-4 h-4 text-green-500" />
                    <span>Verified</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column (Personal + Medical) */}
          <div className="lg:col-span-2 space-y-6">
            {/* Personal Info */}
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h3 className="text-lg font-medium text-gray-900 mb-4">Personal Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="flex flex-col">
                  <span className="text-sm text-gray-600">Name</span>
                  <input
                    value={profileData.name}
                    onChange={(e) => setProfileData({ ...profileData, name: e.target.value })}
                    disabled={!isEditing}
                    className="mt-1 p-2 border rounded"
                  />
                </label>
                <label className="flex flex-col">
                  <span className="text-sm text-gray-600">Email</span>
                  <input
                    value={profileData.email}
                    onChange={(e) => setProfileData({ ...profileData, email: e.target.value })}
                    disabled={!isEditing}
                    className="mt-1 p-2 border rounded"
                  />
                </label>
                <label className="flex flex-col">
                  <span className="text-sm text-gray-600">Phone</span>
                  <input
                    value={profileData.phone}
                    onChange={(e) => setProfileData({ ...profileData, phone: e.target.value })}
                    disabled={!isEditing}
                    className="mt-1 p-2 border rounded"
                  />
                </label>
                <label className="flex flex-col">
                  <span className="text-sm text-gray-600">Date of Birth</span>
                  <input
                    type="date"
                    value={profileData.dateOfBirth}
                    onChange={(e) => setProfileData({ ...profileData, dateOfBirth: e.target.value })}
                    disabled={!isEditing}
                    className="mt-1 p-2 border rounded"
                  />
                </label>
                <label className="flex flex-col md:col-span-2">
                  <span className="text-sm text-gray-600">Location</span>
                  <input
                    value={profileData.location}
                    onChange={(e) => setProfileData({ ...profileData, location: e.target.value })}
                    disabled={!isEditing}
                    className="mt-1 p-2 border rounded"
                  />
                </label>
              </div>
            </div>

            {/* Medical Info */}
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <h3 className="text-lg font-medium text-gray-900 mb-4">Medical Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <label className="flex flex-col">
                  <span className="text-sm text-gray-600">Emergency Contact</span>
                  <input
                    value={profileData.emergencyContact}
                    onChange={(e) => setProfileData({ ...profileData, emergencyContact: e.target.value })}
                    disabled={!isEditing}
                    className="mt-1 p-2 border rounded"
                  />
                </label>
                <label className="flex flex-col">
                  <span className="text-sm text-gray-600">Blood Type</span>
                  <input
                    value={profileData.bloodType}
                    onChange={(e) => setProfileData({ ...profileData, bloodType: e.target.value })}
                    disabled={!isEditing}
                    className="mt-1 p-2 border rounded"
                  />
                </label>
                <label className="flex flex-col">
                  <span className="text-sm text-gray-600">Allergies</span>
                  <input
                    value={profileData.allergies}
                    onChange={(e) => setProfileData({ ...profileData, allergies: e.target.value })}
                    disabled={!isEditing}
                    className="mt-1 p-2 border rounded"
                  />
                </label>
                <label className="flex flex-col">
                  <span className="text-sm text-gray-600">Medications</span>
                  <input
                    value={profileData.medications}
                    onChange={(e) => setProfileData({ ...profileData, medications: e.target.value })}
                    disabled={!isEditing}
                    className="mt-1 p-2 border rounded"
                  />
                </label>
                <label className="flex flex-col md:col-span-2">
                  <span className="text-sm text-gray-600">Conditions</span>
                  <input
                    value={profileData.conditions}
                    onChange={(e) => setProfileData({ ...profileData, conditions: e.target.value })}
                    disabled={!isEditing}
                    className="mt-1 p-2 border rounded"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>
    </MedicalSidebarLayout>
  );
}
