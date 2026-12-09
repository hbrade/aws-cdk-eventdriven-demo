import type { SQSEvent, SQSBatchResponse } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export const handler = async (event: SQSEvent): Promise<SQSBatchResponse> => {
    const batchItemFailures: { itemIdentifier: string }[] = [];

    for (const record of event.Records) {
        try {
            const { orderId } = JSON.parse(record.body).detail ?? {};
            if (!orderId) throw new Error('orderId missing');

            await ddb.send(new PutCommand({
                TableName: process.env.TABLE_NAME,
                Item: { orderId, receivedAt: new Date().toISOString() },
            }));
        } catch (err) {
            console.error('failed', record.messageId, err);
            batchItemFailures.push({ itemIdentifier: record.messageId });
        }
    }

    return { batchItemFailures };
};