import boto3
import json
import os

dynamodb = boto3.resource('dynamodb')
table = dynamodb.Table('MedPalDocuments-v2')
textract = boto3.client('textract')

# Define the 400 KB limit for DynamoDB items, with a small buffer
DYNAMODB_ITEM_LIMIT = 400 * 1024

def lambda_handler(event, context):
    print("Event received:", json.dumps(event))

    try:
        message = json.loads(event['Records'][0]['Sns']['Message'])
        job_id = message['JobId']
        status = message['Status']

        print(f"Processing Textract job {job_id} with status: {status}")

        if status != 'SUCCEEDED':
            print("Job did not succeed, skipping.")
            # Optionally, update the DynamoDB item status to FAILED here
            return

        # HIGH-PRIORITY CHANGE: Use the efficient GSI query instead of a full table scan
        response = table.query(
            IndexName='JobIdIndex', # Assumes a GSI named 'JobIdIndex' with 'jobId' as the partition key
            KeyConditionExpression="jobId = :jid",
            ExpressionAttributeValues={":jid": job_id}
        )

        if not response['Items']:
            print(f"Error: No matching record found in DynamoDB for jobId: {job_id}")
            return

        doc = response['Items'][0]
        document_id = doc['documentId']

        # Fetch paginated results from Textract (this logic is correct)
        pages = []
        next_token = None
        while True:
            if next_token:
                result = textract.get_document_text_detection(JobId=job_id, NextToken=next_token)
            else:
                result = textract.get_document_text_detection(JobId=job_id)

            for block in result.get('Blocks', []):
                if block['BlockType'] == 'LINE':
                    pages.append(block['Text'])

            next_token = result.get('NextToken')
            if not next_token:
                break

        extracted_text = "\n".join(pages)

        # SAFETY CHECK: Ensure the extracted text fits within DynamoDB's 400KB item limit
        if len(extracted_text.encode('utf-8')) >= DYNAMODB_ITEM_LIMIT:
            error_message = f"Extracted text for documentId {document_id} is too large for a single DynamoDB item."
            print(error_message)
            table.update_item(
                Key={'documentId': document_id},
                UpdateExpression="set #s = :r",
                ExpressionAttributeNames={'#s': 'status'},
                ExpressionAttributeValues={':r': 'FAILED_SIZE_LIMIT'}
            )
            return {"statusCode": 400, "body": error_message}

        # CORE LOGIC CHANGE: Update the DynamoDB item with the extracted text directly
        table.update_item(
            Key={'documentId': document_id},
            UpdateExpression="set #s = :r, extractedText = :t",
            ExpressionAttributeNames={'#s': 'status'},
            ExpressionAttributeValues={
                ':r': 'READY',
                ':t': extracted_text  # Store the full text in the item
            }
        )

        print(f"Processing complete for documentId {document_id}. Text stored in DynamoDB.")
        return {"statusCode": 200, "body": "Processed successfully"}

    except Exception as e:
        print(f"Error: {str(e)}")
        # Attempt to find the documentId from