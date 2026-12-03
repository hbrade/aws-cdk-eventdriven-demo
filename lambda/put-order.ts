import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

export const handler = async (event: { orderId: string }) => {
    await ddb.send(new PutCommand({
        TableName: process.env.TABLE_NAME,
        Item: { orderId: event.orderId, receivedAt: new Date().toISOString() },
    }));
    return { stored: event.orderId };
};