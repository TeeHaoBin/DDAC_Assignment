"use client";

import { useState } from "react";
import MedicalSidebarLayout from "@/components/layouts/MedicalSidebarLayout";
import { IconUser, IconEdit, IconLocation, IconShield, IconActivity, IconClock } from "@tabler/icons-react";
import Image from "next/image";

export default function ProfilePage() {
  const [isEditing, setIsEditing] = useState(false);
  const [profileData, setProfileData] = useState({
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

  const activityData = [
    { date: "2024-01-15", action: "Started new chat session", details: "Discussed symptoms related to fever" },
    { date: "2024-01-14", action: "Uploaded medical document", details: "Blood test results from January 2024" },
    { date: "2024-01-12", action: "Updated profile information", details: "Added emergency contact details" },
    { date: "2024-01-10", action: "Chat session completed", details: "Received medication guidance" },
  ];

  return (
    <MedicalSidebarLayout>
      {/* Header */}
      <div className="border-b border-gray-200 p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <IconUser className="w-6 h-6 text-blue-600" />
            <h1 className="text-2xl font-semibold text-gray-900">Profile</h1>
          </div>
          <button
            onClick={() => setIsEditing(!isEditing)}
            className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <IconEdit className="w-4 h-4" />
            <span>{isEditing ? "Cancel" : "Edit Profile"}</span>
          </button>
        </div>
        <p className="text-gray-600 mt-1">Manage your personal and medical information</p>
      </div>

      {/* Page Body */}
      <div className="max-w-4xl mx-auto px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Profile Card */}
          <div className="lg:col-span-1">
            <div className="bg-white border border-gray-200 rounded-lg p-6">
              <div className="text-center">
                <div className="relative inline-block">
                  <Image
                    src="/MedPal.png"
                    alt="Profile Picture"
                    width={80}
                    height={80}
                    className="rounded-full mx-auto"
                  />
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

          {/* Right Column (Personal + Medical + Activity) */}
          <div className="lg:col-span-2 space-y-6">
            {/* Personal Info */}
            {/* ... KEEP ALL YOUR INNER CONTENT HERE EXACTLY AS YOU ALREADY WROTE IT ... */}
          </div>
        </div>
      </div>
    </MedicalSidebarLayout>
  );
}
