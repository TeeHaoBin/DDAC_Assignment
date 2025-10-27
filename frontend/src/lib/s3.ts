import { S3Client } from '@aws-sdk/client-s3';

// Initialize S3 client
export const s3Client = new S3Client({
  // The AWS SDK will automatically find credentials from the environment or ~/.aws/credentials
  region: process.env.AWS_REGION || 'ap-southeast-1',
});

export const S3_BUCKET_NAME = process.env.S3_BUCKET_NAME || 'medpal-uploads';
