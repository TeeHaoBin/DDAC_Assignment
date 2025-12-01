import boto3
import json
import os
import urllib.parse

textract = boto3.client('textract', region_name = 'ap-southeast-1')
dynamodb = boto3.resource('dynamodb')
table = dynamodb.Table('MedPalDocuments-v2')

# These should be set as environment variables in your Lambda configuration
SNS_TOPIC_ARN = os.environ['SNS_TOPIC_ARN']
ROLE_ARN = os.environ['TEXTRACT_SERVICE_ROLE_ARN']

def lambda_handler(event, context):
    try:
        record = event['Records'][0]
        bucket = record['s3']['bucket']['name']

        # IMPROVEMENT: Use urllib.parse.unquote_plus to handle special characters in file names
        key = urllib.parse.unquote_plus(record['s3']['object']['key'])

        # IMPROVEMENT: More robust key parsing
        key_parts = key.split('/')
        if len(key_parts) < 2:
            print(f"Error: Invalid key structure. Expected 'userId/fileName', but got '{key}'")
            return {"statusCode": 400, "body": "Invalid key structure"}

        # This assumes the S3 key structure is 'userId/fileName.ext'
        # The Cognito 'sub' will be used as the userId
        user_id = key_parts[-2]
        document_id = key_parts[-1]

        print(f"Starting async Textract job for S3 object: s3://{bucket}/{key}")

        # Start asynchronous text extraction job
        response = textract.start_document_text_detection(
            DocumentLocation={'S3Object': {'Bucket': bucket, 'Name': key}},
            NotificationChannel={
                'SNSTopicArn': SNS_TOPIC_ARN,
                'RoleArn': ROLE_ARN
            }
        )

        job_id = response['JobId']
        print(f"Started Textract job with JobId: {job_id}")

        # Store initial record in DynamoDB to track the job
        table.put_item(Item={
            'documentId': document_id,
            'userId': user_id,
            'bucket': bucket,
            'key': key,
            'jobId': job_id,
            'status': 'PROCESSING'
        })

        return {"statusCode": 200, "body": json.dumps(f"Started Textract job: {job_id}")}

    except Exception as e:
        print(f"Error: {str(e)}")
        return {"statusCode": 500, "body": str(e)}