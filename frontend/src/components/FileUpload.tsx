'use client';

import { useState, useCallback } from 'react';
import { Upload, FileText, X, Camera, Scan, Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';

interface UploadedFile {
  id: string;
  name: string;
  size: string;
  type: 'pdf' | 'image';
  s3Key?: string;
  url?: string;
  status?: 'PROCESSING' | 'READY' | 'FAILED' | 'UPLOADED';
  processedTextUrl?: string;
  extractedText?: string;
}

const sampleFiles: UploadedFile[] = [
  { id: '1', name: 'blood_test_results.pdf', size: '2.3 MB', type: 'pdf', status: 'READY', extractedText: '' },
  { id: '2', name: 'prescription_image.jpg', size: '1.8 MB', type: 'image', status: 'READY', extractedText: '' }
];

export default function FileUpload() {
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFile[]>(sampleFiles);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const fetchWithTimeout = async (input: RequestInfo, init?: RequestInit, timeout = 15000) => {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(input, { ...init, signal: controller.signal });
      clearTimeout(id);
      return res;
    } catch (err) {
      clearTimeout(id);
      throw err;
    }
  };

  const pollDocument = async (documentId: string) => {
    const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
    const maxAttempts = 60;
    const intervalMs = 3000;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const resp = await fetch(`${base}/api/files/document-text?documentId=${encodeURIComponent(documentId)}`);
        if (resp.status === 404) {
          // Not processed yet — wait and retry
        } else if (!resp.ok) {
          // Treat other errors as permanent failure
          const text = await resp.text().catch(() => '');
          setUploadedFiles(prev => prev.map(f => f.id === documentId ? { ...f, status: 'FAILED' } : f));
          console.error('Error polling document-text:', resp.status, text);
          return;
        } else {
          const data = await resp.json();
          const status = (data.status ?? '').toString().toLowerCase();
          if (status === 'ready' || status === 'completed') {
            const processedUrl = data.processedTextUrl as string | undefined;
            setUploadedFiles(prev => prev.map(f => f.id === documentId ? { ...f, status: 'PROCESSING', processedTextUrl: processedUrl } : f));
            if (processedUrl) {
              try {
                // Fetch processed text (could be JSON or plain text)
                const fetched = await fetchWithTimeout(processedUrl, undefined, 15000);
                const contentType = fetched.headers.get('content-type') ?? '';
                let extracted = '';
                if (contentType.includes('application/json')) {
                  const json = await fetched.json().catch(() => null);
                  extracted = json ? (typeof json === 'string' ? json : JSON.stringify(json, null, 2)) : '';
                } else {
                  extracted = await fetched.text().catch(() => '');
                }
                setUploadedFiles(prev => prev.map(f => f.id === documentId ? { ...f, status: 'READY', extractedText: extracted } : f));
              } catch (err) {
                console.error('Failed to fetch processed text:', err);
                setUploadedFiles(prev => prev.map(f => f.id === documentId ? { ...f, status: 'FAILED' } : f));
              }
            } else {
              // No processed URL returned but status is ready — mark ready
              setUploadedFiles(prev => prev.map(f => f.id === documentId ? { ...f, status: 'READY' } : f));
            }
            return;
          }
          // Otherwise not ready yet - continue polling
        }
      } catch (err) {
        console.warn('Polling attempt failed, retrying...', err);
      }

      // wait before next attempt
      await new Promise(res => setTimeout(res, intervalMs));
    }

    // timed out
    setUploadedFiles(prev => prev.map(f => f.id === documentId ? { ...f, status: 'FAILED' } : f));
    console.warn(`Polling timed out for documentId=${documentId}`);
  };

  const handleFileUploadProcess = async (file: File): Promise<UploadedFile | null> => {
    try {
      // 1. Get pre-signed URL
      const presignedUrlResponse = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}/api/files/upload-url?fileName=${encodeURIComponent(file.name)}&fileType=${encodeURIComponent(file.type)}`);
      if (!presignedUrlResponse.ok) {
        throw new Error(`Failed to get pre-signed URL: ${await presignedUrlResponse.text()}`);
      }
      const { uploadUrl, key } = await presignedUrlResponse.json();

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
      const processResponse = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}/api/files/process-upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ s3Key: key, fileName: file.name, fileType: file.type }),
      });
      if (!processResponse.ok) {
        throw new Error(`Backend processing failed: ${await processResponse.text()}`);
      }
      const { documentId } = await processResponse.json();

      // Return initial file object with PROCESSING status
      return {
        id: documentId,
        name: file.name,
        size: `${(file.size / 1024 / 1024).toFixed(2)} MB`,
        type: file.type.includes('pdf') ? 'pdf' : 'image',
        s3Key: key,
        status: 'PROCESSING',
      };

    } catch (error) {
      console.error('Upload process failed:', error);
      alert(`Upload failed: ${(error as Error).message}`);
      return null;
    }
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    setIsUploading(true);
    const newFiles: UploadedFile[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const uploadedFile = await handleFileUploadProcess(file);
      if (uploadedFile) {
        newFiles.push(uploadedFile);
        // Start polling for this file immediately (do not await)
        pollDocument(uploadedFile.id).catch(err => console.error('Polling error:', err));
      }
    }

    if (newFiles.length > 0) {
      setUploadedFiles(prev => [...prev, ...newFiles]);
    }

    setIsUploading(false);
  };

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
  }, []);

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    await handleFileUpload(files);
    e.target.value = ''; // Reset input
  };

  const removeFile = (id: string) => {
    setUploadedFiles(files => files.filter(file => file.id !== id));
  };

  const getFileIcon = (type: 'pdf' | 'image') => {
    return type === 'pdf' ? FileText : Camera;
  };

  return (
    <div className="space-y-6">
      <motion.div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative border-2 border-dashed rounded-lg p-8 text-center transition-all ${
          isDragOver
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
            <Upload className={`mx-auto h-12 w-12 mb-4 ${
              isDragOver ? 'text-blue-500' : 'text-gray-400'
            }`} />
          )}
        </motion.div>
        
        <h3 className="text-lg font-medium text-gray-900 mb-2">
          {isUploading ? 'Uploading...' : 'Upload Medical Documents'}
        </h3>
        <p className="text-sm text-gray-600 mb-4">
          {isUploading 
            ? 'Please wait while your files are being uploaded'
            : 'Drag and drop your files here, or click to browse'
          }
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
                        {file.status === 'PROCESSING' && (
                          <div className="flex items-center space-x-2 text-xs text-gray-600">
                            <Loader2 className="w-3 h-3 animate-spin text-blue-500" />
                            <span>Processing (OCR)…</span>
                          </div>
                        )}
                        {file.status === 'READY' && (
                          <p className="text-xs text-green-600">✓ OCR ready</p>
                        )}
                        {file.status === 'FAILED' && (
                          <p className="text-xs text-red-600">✕ Processing failed</p>
                        )}
                        {file.status === 'UPLOADED' && file.s3Key && (
                          <p className="text-xs text-green-600">✓ Uploaded to S3</p>
                        )}
                        {!file.status && file.s3Key && (
                          <p className="text-xs text-green-600">✓ Uploaded to S3</p>
                        )}
                      </div>
                      {file.extractedText && (
                        <pre className="mt-2 max-w-lg text-xs text-gray-700 whitespace-pre-wrap bg-white p-2 rounded border border-gray-100">{file.extractedText.slice(0, 800)}</pre>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    {file.processedTextUrl && (
                      <a
                        href={file.processedTextUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs px-3 py-1 bg-blue-50 text-blue-700 rounded"
                      >
                        Open OCR
                      </a>
                    )}
                    <button
                      onClick={() => removeFile(file.id)}
                      className="p-1 text-gray-400 hover:text-red-500 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      )}

      <motion.button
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