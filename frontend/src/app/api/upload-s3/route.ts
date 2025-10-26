import { NextRequest, NextResponse } from 'next/server';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { s3Client, S3_BUCKET_NAME } from '@/lib/s3';
import { processDocument } from '@/lib/documentProcessor';
import { saveOCRResult } from '@/lib/dynamodb';
import { v4 as uuidv4 } from 'uuid';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;

    if (!file) {
      return NextResponse.json({
        success: false,
        error: 'No file provided'
      }, { status: 400 });
    }

    // Validate file type
    const allowedTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json({
        success: false,
        error: 'Invalid file type. Only PDF, JPG, PNG, and GIF files are allowed.'
      }, { status: 400 });
    }

    // Validate file size (10MB limit)
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (file.size > maxSize) {
      return NextResponse.json({
        success: false,
        error: 'File size too large. Maximum size is 10MB.'
      }, { status: 400 });
    }

    // Generate unique filename
    const fileExtension = file.name.split('.').pop();
    const uniqueFileName = `${uuidv4()}.${fileExtension}`;
    const key = `medpal-uploads/${uniqueFileName}`;

    // Convert file to buffer
    const buffer = Buffer.from(await file.arrayBuffer());

    // Upload to S3
    const command = new PutObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: key,
      Body: buffer,
      ContentType: file.type,
      Metadata: {
        originalName: file.name,
        uploadedAt: new Date().toISOString(),
        uploadedBy: 'medpal-user',
      },
    });

    await s3Client.send(command);

    // Construct file URL
    const fileUrl = `https://${S3_BUCKET_NAME}.s3.${process.env.AWS_REGION || 'us-east-1'}.amazonaws.com/${key}`;

    // Process document for text extraction (if applicable)
    const documentResult = await processDocument(fileUrl, file.name);

    // Save OCR result to DynamoDB
    const documentId = uuidv4();
    let documentProcessingResult;

    if (documentResult.success && documentResult.extractedText) {
      const ocrData = {
        id: documentId,
        fileName: file.name,
        fileUrl: fileUrl,
        extractedText: documentResult.extractedText,
        uploadedAt: new Date().toISOString(),
        s3Key: key,
        documentType: documentResult.documentType,
      };
      await saveOCRResult(ocrData);
      documentProcessingResult = {
        success: true,
        extractedText: documentResult.extractedText,
        documentType: documentResult.documentType
      };
    } else {
      documentProcessingResult = {
        success: false,
        error: documentResult.error || 'Text extraction failed.'
      };
    }

    // Return success response
    return NextResponse.json({
      success: true,
      message: 'File uploaded successfully',
      documentId: documentId, // Return the ID for the chat backend
      fileName: file.name,
      fileSize: `${(file.size / 1024 / 1024).toFixed(2)} MB`,
      fileType: file.type,
      fileUrl: fileUrl,
      s3Key: key,
      documentProcessing: documentProcessingResult,
    });
  } catch (error) {
    console.error('S3 upload error:', error);
    return NextResponse.json({
      success: false,
      error: 'Failed to upload file to S3. Please try again.'
    }, { status: 500 });
  }
}