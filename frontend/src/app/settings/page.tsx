"use client";

import MedicalSidebarLayout from "@/components/layouts/MedicalSidebarLayout";
import {
  IconSettings,
  IconPalette,
} from "@tabler/icons-react";
import { useTheme } from "@/contexts/ThemeContext";

export default function SettingsPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <MedicalSidebarLayout>
      {/* Header */}
      <div className="border-b border-gray-200 dark:border-gray-700 p-6">
        <div className="flex items-center space-x-3">
          <IconSettings className="w-6 h-6 text-blue-600" />
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
            Settings
          </h1>
        </div>
        <p className="text-gray-600 dark:text-gray-300 mt-1">
          Manage your MedPal preferences and account settings
        </p>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-6 py-8 space-y-8">
          {/* Appearance */}
          <div className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-6">
            <div className="flex items-center space-x-3 mb-4">
              <IconPalette className="w-5 h-5 text-gray-600 dark:text-gray-400" />
              <h2 className="text-lg font-medium text-gray-900 dark:text-white">
                Appearance
              </h2>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Dark Mode
                </label>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Use dark theme across the application
                </p>
              </div>

              <button
                onClick={toggleTheme}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${theme === "dark" ? "bg-blue-600" : "bg-gray-200"
                  }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${theme === "dark" ? "translate-x-6" : "translate-x-1"
                    }`}
                />
              </button>
            </div>
          </div>


          {/* Danger Zone */}
          <div className="bg-red-50 border border-red-200 rounded-lg p-6">
            <h2 className="text-lg font-medium text-red-900 mb-4">
              Danger Zone
            </h2>

            <button className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700">
              Clear All Chat History
            </button>

            <button className="px-4 py-2 ml-3 bg-red-600 text-white rounded-lg hover:bg-red-700">
              Delete Account
            </button>

            <p className="text-xs text-red-600 mt-2">
              These actions cannot be undone.
            </p>
          </div>
        </div>
      </div>
    </MedicalSidebarLayout>
  );
}
