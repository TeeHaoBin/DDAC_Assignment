'use client';

import { useState, useEffect, useRef } from 'react';
import {
  Send,
  Upload,
  Menu,
  FileText,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import MessageContent from './MessageContent';

interface ChatMessage {
  userId: string;
  sessionId: string;
  timestamp: string;
  messageId: string;
  sender: 'Doctor' | 'User' | 'AI';
  message: string;
  attachments?: Array<{
    documentId: string;
    fileName: string;
    fileType: string;
  }>;
  metadata?: {
    intent?: string;
    isSensitive?: boolean;
  };
}

interface ChatInterfaceProps {
  activeSessionId: string;
  onSidebarToggle?: () => void;
  onNewSession?: (sessionId: string) => void;
}

interface FileUploadResponse {
  success: boolean;
  message?: string;
  error?: string;
  documentId?: string;
  fileName?: string;
  fileSize?: string;
  fileType?: string;
  fileUrl?: string;
  s3Key?: string;
  documentProcessing?: {
    success: boolean;
    extractedText?: string;
    documentType?: string;
    error?: string;
  };
}

export default function ChatInterface({
  activeSessionId,
  onSidebarToggle,
  onNewSession,
}: ChatInterfaceProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showDocuments, setShowDocuments] = useState(false);
  const [previewDocument, setPreviewDocument] = useState<{
    documentId: string;
    fileName: string;
    fileType: string;
  } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCurrentSessionId(activeSessionId);
    if (activeSessionId) {
      fetchMessages(activeSessionId);
    } else {
      setMessages([]);
    }
  }, [activeSessionId]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const fetchMessages = async (sessionId: string) => {
    if (!sessionId) return;
    try {
      setLoading(true);
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/chat/sessions/${sessionId}`
      );
      if (response.ok) {
        const data = await response.json();
        setMessages(data);
      } else {
        console.error('Failed to fetch messages:', await response.text());
        setMessages([]);
      }
    } catch (error) {
      console.error('Error fetching messages:', error);
      setMessages([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!inputValue.trim() && !selectedFile) return;

    const userMessageText = inputValue;
    setInputValue('');
    setLoading(true);

    let docId = documentId;
    let uploadedFileInfo = null;
    let aiMessagePlaceholder: ChatMessage | null = null;

    try {
      // Handle file upload first
      if (selectedFile) {
        setIsUploading(true);
        const fileUploadResult = await handleFileUpload(selectedFile);
        setIsUploading(false);

        if (!fileUploadResult || !fileUploadResult.documentId) {
          alert(
            `File upload failed: ${fileUploadResult?.error || 'Unknown error'}`
          );
          setLoading(false);
          return;
        }
        docId = fileUploadResult.documentId;
        setDocumentId(docId);

        uploadedFileInfo = {
          documentId: docId,
          fileName: fileUploadResult.fileName || selectedFile.name,
          fileType: selectedFile.type,
        };
      }

      const tempSessionId = currentSessionId || 'temp-session';
      const tempMessageId = `msg_${Date.now()}`;

      const userMessage: ChatMessage = {
        userId: 'user_placeholder',
        sessionId: tempSessionId,
        timestamp: new Date().toISOString(),
        messageId: tempMessageId,
        sender: 'User',
        message: userMessageText,
        attachments: uploadedFileInfo ? [uploadedFileInfo] : undefined,
      };

      aiMessagePlaceholder = {
        userId: 'user_placeholder',
        sessionId: tempSessionId,
        timestamp: new Date().toISOString(),
        messageId: `msg_ai_${Date.now()}`,
        sender: 'AI',
        message: '▋',
      };

      setMessages((prev) => [...prev, userMessage, aiMessagePlaceholder]);
      setSelectedFile(null);

      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/api/chat/message/stream`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sessionId: currentSessionId,
            message: userMessageText,
            documentId: docId,
            fileName: uploadedFileInfo?.fileName,
            fileType: uploadedFileInfo?.fileType,
          }),
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        const errorMessage =
          errorData.error || `HTTP error! status: ${response.status}`;
        throw new Error(errorMessage);
      }

      const newSessionId = response.headers.get('X-Session-Id');
      if (newSessionId && !currentSessionId) {
        setCurrentSessionId(newSessionId);
        if (onNewSession) {
          onNewSession(newSessionId);
        }
      }

      const finalSessionId = newSessionId || currentSessionId;

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('Failed to get response reader');
      }

      const decoder = new TextDecoder();
      let aiResponse = '';
      setLoading(false);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        aiResponse += decoder.decode(value, { stream: true });
        setMessages((prev) =>
          prev.map((msg) =>
            msg.messageId === aiMessagePlaceholder!.messageId
              ? { ...msg, sessionId: finalSessionId, message: aiResponse + '▋' }
              : msg.messageId === tempMessageId
              ? { ...msg, sessionId: finalSessionId }
              : msg
          )
        );
      }

      setMessages((prev) =>
        prev.map((msg) =>
          msg.messageId === aiMessagePlaceholder!.messageId
            ? { ...msg, sessionId: finalSessionId, message: aiResponse }
            : msg
        )
      );
    } catch (error) {
      console.error('Send message error:', error);
      const errorMessage =
        error instanceof Error ? error.message : 'Failed to get AI response.';

      if (aiMessagePlaceholder) {
        setMessages((prev) =>
          prev.filter(
            (msg) => msg.messageId !== aiMessagePlaceholder!.messageId
          )
        );
      }

      const aiError: ChatMessage = {
        userId: 'user_placeholder',
        sessionId: currentSessionId || 'error-session',
        timestamp: new Date().toISOString(),
        messageId: `msg_err_${Date.now()}`,
        sender: 'AI',
        message: `Error: ${errorMessage}`,
      };
      setMessages((prev) => [...prev, aiError]);
    } finally {
      setLoading(false);
      setIsUploading(false);
    }
  };

  const handleFileUpload = async (file: File): Promise<FileUploadResponse> => {
    const formData = new FormData();
    formData.append('file', file);

    try {
      const apiUrl =
        process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:5000';
      const response = await fetch(`${apiUrl}/api/files/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({
          error: 'Backend returned a non-JSON error response.',
        }));
        throw new Error(
          errorData.error ||
            `File upload failed with status: ${response.status}`
        );
      }

      const result = await response.json();
      return {
        success: true,
        documentId: result.documentId,
        fileName: file.name,
      };
    } catch (error) {
      console.error('File upload process failed:', error);
      return { success: false, error: (error as Error).message };
    }
  };

  const formatTimestamp = (timestamp: string) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      const validTypes = [
        'image/jpeg',
        'image/jpg',
        'image/png',
        'application/pdf',
      ];
      if (validTypes.includes(file.type)) {
        setSelectedFile(file);
        setDocumentId(null);
      } else {
        alert('Please select an image file (JPEG, JPG, PNG or PDF) document.');
      }
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      const file = files[0];
      const validTypes = [
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/gif',
        'application/pdf',
      ];
      if (validTypes.includes(file.type)) {
        setSelectedFile(file);
        setDocumentId(null);
      } else {
        alert('Please select an image file (JPEG, PNG, GIF) or PDF document.');
      }
    }
  };

  const getAllDocuments = () => {
    const docs: Array<{
      documentId: string;
      fileName: string;
      fileType: string;
      timestamp: string;
      messageId: string;
    }> = [];

    messages.forEach((msg) => {
      if (msg.attachments && msg.attachments.length > 0) {
        msg.attachments.forEach((attachment) => {
          docs.push({
            documentId: attachment.documentId,
            fileName: attachment.fileName,
            fileType: attachment.fileType,
            timestamp: msg.timestamp,
            messageId: msg.messageId,
          });
        });
      }
    });

    return docs;
  };

  const scrollToMessage = (messageId: string) => {
    const element = document.getElementById(`message-${messageId}`);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element.classList.add('highlight-message');
      setTimeout(() => {
        element.classList.remove('highlight-message');
      }, 2000);
    }
  };

  const getDocumentUrl = (documentId: string) => {
    const apiUrl =
      process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:5000';
    return `${apiUrl}/api/files/view/${documentId}`;
  };

  const allDocuments = getAllDocuments();

  return (
    <div className="flex flex-col h-full bg-white chat-container relative">
      {/* Chat Header */}
      <div className="border-b border-gray-200 p-4">
        <div className="flex items-center justify-between">
          <button
            onClick={onSidebarToggle}
            className="lg:hidden p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
            aria-label="Toggle sidebar"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="flex-1 flex items-center justify-center lg:justify-center">
            <h1 className="text-xl font-semibold text-gray-900">
              Chat with MedPal
              {activeSessionId && (
                <span className="ml-2 text-sm text-gray-500 font-normal">
                  Session: {activeSessionId.slice(-6)}
                </span>
              )}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {allDocuments.length > 0 && (
              <button
                onClick={() => setShowDocuments(!showDocuments)}
                className="relative p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
                aria-label="View documents"
              >
                <FileText className="w-5 h-5" />
                <span className="absolute -top-1 -right-1 bg-blue-500 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center font-medium">
                  {allDocuments.length}
                </span>
              </button>
            )}
            <div className="lg:hidden w-9"></div>
          </div>
        </div>
      </div>

      {/* Documents Sidebar */}
      <AnimatePresence>
        {showDocuments && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowDocuments(false)}
              className="fixed inset-0 bg-black bg-opacity-20 z-40 backdrop-blur-sm"
            />

            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 h-full w-80 bg-white shadow-2xl z-50 flex flex-col"
            >
              <div className="flex items-center justify-between p-4 border-b border-gray-200">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900">
                    Documents
                  </h2>
                  <p className="text-xs text-gray-500 mt-1">
                    {allDocuments.length} file
                    {allDocuments.length !== 1 ? 's' : ''} in this session
                  </p>
                </div>
                <button
                  onClick={() => setShowDocuments(false)}
                  className="p-2 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                {allDocuments.length === 0 ? (
                  <div className="text-center text-gray-500 py-8">
                    <FileText className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                    <p className="text-sm">No documents uploaded yet</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {allDocuments.map((doc, index) => {
                      const isImage = doc.fileType.includes('image');

                      return (
                        <motion.div
                          key={`${doc.documentId}-${index}`}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: index * 0.05 }}
                          className="p-3 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors border border-gray-200"
                        >
                          <div className="flex items-start gap-3">
                            <div
                              className={`flex-shrink-0 w-10 h-10 rounded-lg flex items-center justify-center ${
                                isImage ? 'bg-purple-100' : 'bg-red-100'
                              }`}
                            >
                              {isImage ? (
                                <ImageIcon className="w-5 h-5 text-purple-600" />
                              ) : (
                                <FileText className="w-5 h-5 text-red-600" />
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-gray-900 truncate">
                                {doc.fileName}
                              </p>
                              <p className="text-xs text-gray-500 mt-1">
                                {new Date(doc.timestamp).toLocaleString()}
                              </p>
                              <div className="flex items-center gap-2 mt-2">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setPreviewDocument(doc);
                                  }}
                                  className={`text-xs px-2 py-1 rounded hover:opacity-80 transition-opacity ${
                                    isImage
                                      ? 'bg-purple-500 text-white'
                                      : 'bg-red-500 text-white'
                                  }`}
                                >
                                  View {isImage ? 'Image' : 'PDF'}
                                </button>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    scrollToMessage(doc.messageId);
                                    setShowDocuments(false);
                                  }}
                                  className="text-xs px-2 py-1 rounded bg-gray-200 text-gray-700 hover:bg-gray-300 transition-colors"
                                >
                                  Jump to message
                                </button>
                              </div>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-gray-200 bg-gray-50">
                <p className="text-xs text-gray-500 text-center">
                  View documents or jump to their messages
                </p>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Document Preview Modal */}
      <AnimatePresence>
        {previewDocument && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPreviewDocument(null)}
              className="fixed inset-0 bg-black bg-opacity-50 z-50 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-4 md:inset-8 lg:inset-16 bg-white rounded-xl shadow-2xl z-50 flex flex-col"
            >
              {/* Preview Header */}
              <div className="flex items-center justify-between p-4 border-b border-gray-200 bg-gray-50">
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-semibold text-gray-900 truncate">
                    {previewDocument.fileName}
                  </h3>
                  <p className="text-xs text-gray-500 mt-1">
                    {previewDocument.fileType.includes('image')
                      ? 'Image'
                      : 'PDF'}{' '}
                    Document
                  </p>
                </div>
                <button
                  onClick={() => setPreviewDocument(null)}
                  className="ml-4 p-2 rounded-lg text-gray-600 hover:bg-gray-200 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Preview Content */}
              <div className="flex-1 overflow-auto bg-gray-100 p-4">
                <div className="max-w-5xl mx-auto">
                  {previewDocument.fileType.includes('image') ? (
                    <img
                      src={getDocumentUrl(previewDocument.documentId)}
                      alt={previewDocument.fileName}
                      className="w-full h-auto rounded-lg shadow-lg bg-white"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="400" height="300"%3E%3Crect fill="%23f3f4f6" width="400" height="300"/%3E%3Ctext x="50%25" y="50%25" font-family="Arial" font-size="16" fill="%239ca3af" text-anchor="middle" dy=".3em"%3EImage not found%3C/text%3E%3C/svg%3E';
                      }}
                    />
                  ) : (
                    <iframe
                      src={getDocumentUrl(previewDocument.documentId)}
                      className="w-full h-[calc(100vh-200px)] rounded-lg shadow-lg bg-white"
                      title={previewDocument.fileName}
                    />
                  )}
                </div>
              </div>

              {/* Preview Footer */}
              <div className="p-4 border-t border-gray-200 bg-gray-50">
                <div className="flex justify-end gap-2">
                  <a
                    href={getDocumentUrl(previewDocument.documentId)}
                    download={previewDocument.fileName}
                    className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors text-sm font-medium"
                    onClick={(e) => e.stopPropagation()}
                  >
                    Download
                  </a>
                  <button
                    onClick={() => setPreviewDocument(null)}
                    className="px-4 py-2 bg-gray-200 text-gray-700 rounded-lg hover:bg-gray-300 transition-colors text-sm font-medium"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
          {loading && messages.length === 0 ? (
            <div className="text-center text-gray-500 py-8">
              Loading messages...
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center text-gray-500 py-8">
              <p>How can I help you today?</p>
            </div>
          ) : (
            <AnimatePresence>
              {messages.map((message) => (
                <motion.div
                  key={message.messageId}
                  id={`message-${message.messageId}`}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                  className="group"
                >
                  <div
                    className={`flex ${
                      message.sender === 'User'
                        ? 'justify-end'
                        : 'justify-start'
                    } mb-6`}
                  >
                    <div
                      className={`flex max-w-[85%] sm:max-w-[80%] ${
                        message.sender === 'User'
                          ? 'flex-row-reverse'
                          : 'flex-row'
                      }`}
                    >
                      <div
                        className={`flex-shrink-0 ${
                          message.sender === 'User' ? 'ml-3' : 'mr-3'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                            message.sender === 'User'
                              ? 'bg-blue-500 text-white'
                              : 'bg-green-500 text-white'
                          }`}
                        >
                          {message.sender === 'User' ? 'U' : 'AI'}
                        </div>
                      </div>

                      <div className="flex-1">
                        {message.attachments &&
                          message.attachments.length > 0 && (
                            <div className="mb-2">
                              {message.attachments.map((attachment, idx) => (
                                <div
                                  key={idx}
                                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs mb-1 ${
                                    message.sender === 'User'
                                      ? 'bg-blue-400 text-white'
                                      : 'bg-gray-200 text-gray-700'
                                  }`}
                                >
                                  <Upload className="w-3 h-3" />
                                  <span className="font-medium">
                                    {attachment.fileName}
                                  </span>
                                  {attachment.fileType.includes('pdf') && (
                                    <span className="text-xs opacity-75">
                                      PDF
                                    </span>
                                  )}
                                  {attachment.fileType.includes('image') && (
                                    <span className="text-xs opacity-75">
                                      Image
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        <div
                          className={`px-4 py-3 rounded-2xl ${
                            message.sender === 'User'
                              ? 'bg-blue-500 text-white'
                              : 'bg-gray-50 text-gray-900 border border-gray-200'
                          }`}
                        >
                          <MessageContent
                            content={message.message}
                            isAI={message.sender === 'AI'}
                          />
                          {message.metadata?.isSensitive && (
                            <span className="inline-block mt-2 text-xs bg-amber-200 text-amber-800 px-2 py-1 rounded">
                              PHI
                            </span>
                          )}
                        </div>
                        <div
                          className={`text-xs text-gray-500 mt-1 ${
                            message.sender === 'User'
                              ? 'text-right'
                              : 'text-left'
                          }`}
                        >
                          {formatTimestamp(message.timestamp)}
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input Area */}
      <div className="border-t border-gray-200 bg-white">
        <div className="max-w-3xl mx-auto px-4 py-4 sm:px-6">
          {selectedFile && (
            <div className="mb-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Upload className="w-4 h-4 text-blue-600" />
                  <span className="text-sm text-blue-800 font-medium">
                    {selectedFile.name}
                  </span>
                  <span className="text-xs text-blue-600">
                    ({(selectedFile.size / 1024).toFixed(1)} KB)
                  </span>
                  <span className="text-xs text-green-600 font-medium">
                    Ready to send
                  </span>
                </div>
                <button
                  onClick={() => {
                    setSelectedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className="text-blue-600 hover:text-blue-800 p-1"
                  title="Remove file"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          <div className="relative">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileSelect}
              accept="image/*,.pdf"
              className="hidden"
            />
            <div className="flex items-end space-x-2 bg-gray-50 rounded-2xl border border-gray-200 p-2">
              <button
                onClick={triggerFileInput}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`p-2 rounded-xl transition-all duration-200 ${
                  isDragOver
                    ? 'bg-blue-100 text-blue-600 border-2 border-blue-300 border-dashed scale-110'
                    : 'text-gray-500 hover:text-gray-700 hover:bg-gray-200'
                }`}
                title="Upload document or image (drag & drop supported)"
              >
                <Upload
                  className={`w-4 h-4 ${isDragOver ? 'animate-bounce' : ''}`}
                />
              </button>
              <textarea
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Message MedPal..."
                className="flex-1 px-3 py-2 bg-transparent border-0 resize-none focus:outline-none text-sm min-h-[40px] max-h-32"
                onKeyPress={(e) => {
                  if (
                    e.key === 'Enter' &&
                    !e.shiftKey &&
                    !loading &&
                    !isUploading
                  ) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                disabled={loading || isUploading}
                rows={1}
                style={{
                  height: 'auto',
                  minHeight: '40px',
                }}
                onInput={(e) => {
                  const target = e.target as HTMLTextAreaElement;
                  target.style.height = 'auto';
                  target.style.height =
                    Math.min(target.scrollHeight, 128) + 'px';
                }}
              />
              <button
                onClick={handleSend}
                disabled={
                  loading ||
                  isUploading ||
                  (!inputValue.trim() && !selectedFile)
                }
                className="p-2 bg-blue-500 text-white rounded-xl hover:bg-blue-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>

          {currentSessionId && (
            <div className="mt-2 text-xs text-gray-400 text-center">
              Session: {currentSessionId.slice(-6)}
              {selectedFile && <span> • File will be uploaded when sent</span>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
