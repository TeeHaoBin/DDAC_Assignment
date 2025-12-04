'use client';

import { useState, useCallback } from 'react';
import { Upload, FileText, X, Camera, Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from "@/contexts/AuthContext";

interface UploadedFile {
  id: string;
  name: string;
  size: string;
  type: 'pdf' | 'image';
  status: 'UPLOADING' | 'PROCESSING' | 'FAILED';
}

export default function FileUpload() {
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const { fetchWithAuth } = useAuth();

  // This function now sends the file directly to your .NET backend
  const handleFileSubmit = async (file: File) => {
    const newFileId = `${file.name}-${Date.now()}`;
    const newFile: UploadedFile = {
      id: newFileId,
      name: file.name,
      size: `${(file.size / 1024 / 1024).toFixed(2)} MB`,
      type: file.type.includes('pdf') ? 'pdf' : 'image',
      status: 'UPLOADING',
    };

    // Add to UI immediately with "UPLOADING" status
    setUploadedFiles(prev => [...prev, newFile]);

    const formData = new FormData();
    formData.append('file', file);

    try {
      // This URL must point to your running .NET backend API
      const apiUrl = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:5000';
      
      if (!fetchWithAuth) {
        throw new Error('Authentication not available');
      }
      
      const response = await fetchWithAuth(`${apiUrl}/api/files/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        throw new Error('Backend failed to process the file.');
      }

      // If backend response is OK, the async pipeline has started.
      // Update status to "PROCESSING"
      setUploadedFiles(prev =>
        prev.map(f => (f.id === newFileId ? { ...f, status: 'PROCESSING' } : f))
      );

    } catch (error) {
      console.error('Error during file upload:', error);
      // Update status to "FAILED" on error
      setUploadedFiles(prev =>
        prev.map(f => (f.id === newFileId ? { ...f, status: 'FAILED' } : f))
      );
    }
  };

  const handleFileUpload = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      // No need to await here, let them upload in parallel
      handleFileSubmit(files[i]);
    }
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  }, []);

  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer.files;
    await handleFileUpload(files);
  }, [handleFileUpload]);

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    await handleFileUpload(files);
    e.target.value = '';
  };

  const removeFile = (id: string) => {
    setUploadedFiles(files => files.filter(file => file.id !== id));
  };

  const getFileIcon = (type: 'pdf' | 'image') => {
    return type === 'pdf' ? FileText : Camera;
  };

  const isUploading = uploadedFiles.some(f => f.status === 'UPLOADING');

  return (
    <div className="space-y-6">
      {/* Upload Box */}
      <motion.div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative border-2 border-dashed rounded-lg p-8 text-center transition-all ${isDragOver
          ? 'border-blue-400 bg-blue-50'
          : 'border-gray-300 hover:border-gray-400 hover:bg-gray-50'
          }`}
        whileHover={{ scale: 1.02 }}
        transition={{ duration: 0.2 }}
      >
        <motion.div
          initial={{ scale: 1 }}
          animate={{ scale: isDragOver ? 1.1 : 1 }}
          transition={{ duration: 0.2 }}
        >
          {isUploading ? (
            <Loader2 className="mx-auto h-12 w-12 mb-4 text-blue-500 animate-spin" />
          ) : (
            <Upload
              className={`mx-auto h-12 w-12 mb-4 ${isDragOver ? 'text-blue-500' : 'text-gray-400'
                }`}
            />
          )}
        </motion.div>

        <h3 className="text-lg font-medium text-gray-900 mb-2">
          {isUploading ? 'Uploading...' : 'Upload Medical Documents'}
        </h3>

        <p className="text-sm text-gray-600 mb-4">
          {isUploading
            ? 'Please wait while your files are being uploaded'
            : 'Drag and drop your files here, or click to browse'}
        </p>

        <p className="text-xs text-gray-500">
          Supports PDF, JPG, PNG files (Max 10MB each)
        </p>

        <input
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png"
          onChange={handleFileInputChange}
          disabled={isUploading}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        />
      </motion.div>

      {/* File List */}
      {uploadedFiles.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-sm font-medium text-gray-900">Uploaded Files</h4>
          <div className="space-y-2">
            {uploadedFiles.map((file) => {
              const IconComponent = getFileIcon(file.type);
              return (
                <motion.div
                  key={file.id}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="flex items-center justify-between p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
                >
                  <div className="flex items-center space-x-3">
                    <div className="flex items-center justify-center w-8 h-8 bg-white rounded border">
                      <IconComponent className="w-4 h-4 text-gray-600" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900">{file.name}</p>
                      <p className="text-xs text-gray-500">{file.size}</p>
                      <div className="mt-1">
                        {file.status === 'UPLOADING' && (
                          <div className="flex items-center space-x-2 text-xs text-blue-600">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>Uploading...</span>
                          </div>
                        )}
                        {file.status === 'PROCESSING' && (
                          <div className="flex items-center space-x-2 text-xs text-gray-600">
                            <Loader2 className="w-3 h-3 animate-spin text-blue-500" />
                            <span>Processing...</span>
                          </div>
                        )}
                        {file.status === 'FAILED' && (
                          <p className="text-xs text-red-600">✕ Upload failed</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => removeFile(file.id)}
                    className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
