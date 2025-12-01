'use client';

import { useState, useCallback } from 'react';
import { Upload, FileText, X, Camera, Scan, Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAuth } from "@/contexts/AuthContext";

interface UploadedFile {
  id: string;
  name: string;
  size: string;
  type: 'pdf' | 'image';
  s3Key?: string;
  url?: string;
}

export default function FileUpload() {
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const { accessToken } = useAuth();

  const handleFileUploadProcess = useCallback(async (file: File): Promise<UploadedFile | null> => {
    try {
      // 1. Get pre-signed URL
      const presignedUrlResponse = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/files/upload-url?fileName=${encodeURIComponent(file.name)}&fileType=${encodeURIComponent(file.type)}`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        }
      );

      if (!presignedUrlResponse.ok) {
        throw new Error(`Failed to get pre-signed URL: ${await presignedUrlResponse.text()}`);
      }

      const { uploadUrl, key, documentId } = await presignedUrlResponse.json();

      // 2. Upload to S3
      const s3UploadResponse = await fetch(uploadUrl, {
        method: 'PUT',
        body: file,
        headers: { 'Content-Type': file.type },
      });

      if (!s3UploadResponse.ok) {
        throw new Error(`S3 upload failed: ${await s3UploadResponse.text()}`);
      }

      // 3. Notify backend to process
      const processResponse = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/files/process-upload`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            s3Key: key,
            fileName: file.name,
            fileType: file.type,
          }),
        }
      );

      if (!processResponse.ok) {
        throw new Error(`Backend processing failed: ${await processResponse.text()}`);
      }

      const { documentId: finalDocId } = await processResponse.json();

      return {
        id: finalDocId || documentId,
        name: file.name,
        size: `${(file.size / 1024 / 1024).toFixed(2)} MB`,
        type: file.type.includes('pdf') ? 'pdf' : 'image',
        s3Key: key,
      };
    } catch (error) {
      console.error('Upload process failed:', error);
      alert(`Upload failed: ${(error as Error).message}`);
      return null;
    }
  }, [accessToken]);

  const handleFileUpload = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    setIsUploading(true);
    const newFiles: UploadedFile[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const uploadedFile = await handleFileUploadProcess(file);
      if (uploadedFile) newFiles.push(uploadedFile);
    }

    if (newFiles.length > 0) {
      setUploadedFiles(prev => [...prev, ...newFiles]);
    }

    setIsUploading(false);
  }, [handleFileUploadProcess]);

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

  // NEW: OCR Processing Handler
  const handleOcrProcess = async () => {
    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/files/run-ocr`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({
            documents: uploadedFiles.map(f => f.s3Key),
          }),
        }
      );

      if (!response.ok) {
        throw new Error(await response.text());
      }

      alert('OCR processing started successfully!');
    } catch (error) {
      console.error(error);
      alert(`OCR failed: ${(error as Error).message}`);
    }
  };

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
                      {file.s3Key && (
                        <p className="text-xs text-green-600">✓ Uploaded to S3</p>
                      )}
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

      {/* OCR Button */}
      <motion.button
        onClick={handleOcrProcess}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        className="w-full flex items-center justify-center space-x-2 px-4 py-3 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors font-medium"
      >
        <Scan className="w-5 h-5" />
        <span>Process with OCR</span>
      </motion.button>
    </div>
  );
}
