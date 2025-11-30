'use client';

import { useState, useEffect, useRef } from 'react';
import { Send, Upload, Menu } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import MessageContent from './MessageContent';

interface ChatMessage {
  userId: string;
  sessionId: string;
  timestamp: string;
  messageId: string;
  sender: 'Doctor' | 'User' | 'AI';
  message: string;
  metadata?: {
    intent?: string;
    isSensitive?: boolean;
  };
}

interface ChatInterfaceProps {
  activeSessionId: string; // Changed: No longer optional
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

        // Store file info to attach to message
        uploadedFileInfo = {
          documentId: docId,
          fileName: fileUploadResult.fileName || selectedFile.name,
          fileType: selectedFile.type,
        };
      }

      const tempSessionId = currentSessionId || 'temp-session';
      const tempMessageId = `msg_${Date.now()}`;

      // Create user message WITH attachment info
      const userMessage: ChatMessage = {
        userId: 'user_placeholder',
        sessionId: tempSessionId,
        timestamp: new Date().toISOString(),
        messageId: tempMessageId,
        sender: 'User',
        message: userMessageText,
        attachments: uploadedFileInfo ? [uploadedFileInfo] : undefined, // Add this!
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
            documentId: docId, // This is already being sent
          }),
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        const errorMessage =
          errorData.error || `HTTP error! status: ${response.status}`;
        throw new Error(errorMessage);
      }

      // This is the crucial part: get the session ID from the header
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

      // Final update to remove the cursor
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

      // Safely remove the placeholder if it was added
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
        setDocumentId(null); // Reset documentId when a new file is selected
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
        setDocumentId(null); // Reset documentId when a new file is selected
      } else {
        alert('Please select an image file (JPEG, PNG, GIF) or PDF document.');
      }
    }
  };

  return (
    <div className="flex flex-col h-full bg-white chat-container">
      {/* Chat Header */}
      <div className="border-b border-gray-200 p-4">
        <div className="flex items-center justify-between">
          {/* Hamburger Menu for Mobile/iPad */}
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

          {/* Spacer for mobile to keep title centered */}
          <div className="lg:hidden w-9"></div>
        </div>
      </div>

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
                      {/* Avatar */}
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

                      {/* Message Content */}
                      <div className="flex-1">
                        {/* Show attachments ABOVE the message text */}
                        {message.attachments &&
                          message.attachments.length > 0 && (
                            <div className="mb-2">
                              {message.attachments.map((attachment, idx) => (
                                <div
                                  key={idx}
                                  className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs ${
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

                        {/* Message text */}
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
          {/* File Upload Section */}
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

          {/* Chat Input */}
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

          {/* Session Info */}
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
