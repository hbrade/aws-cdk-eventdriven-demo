import { Construct } from 'constructs';
import * as cdk from 'aws-cdk-lib/core';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import * as sources from 'aws-cdk-lib/aws-lambda-event-sources';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as path from 'node:path';

export class AwsCdkEventdrivenDemoStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const table = new dynamodb.TableV2(this, 'OrdersTable', {
      partitionKey: {
        name: 'orderId',
        type: dynamodb.AttributeType.STRING
      },
      billing: dynamodb.Billing.onDemand(),
      removalPolicy: cdk.RemovalPolicy.DESTROY
    });

    const logGroup = new logs.LogGroup(this, 'PutOrderLogs', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY
    });

    const lambdaTimeout = cdk.Duration.seconds(10);
    const putOrderHandler = new nodejs.NodejsFunction(this, 'PutOrderHandler', {
      entry: path.join(__dirname, '../lambda/put-order.ts'),
      runtime: lambda.Runtime.NODEJS_22_X,
      timeout: lambdaTimeout,
      environment: {
        TABLE_NAME: table.tableName
      },
      logGroup
    });
    table.grantWriteData(putOrderHandler);

    const deadLetterQueue = new sqs.Queue(this, 'OrdersDlq', {
      retentionPeriod: cdk.Duration.days(14)
    });

    const visibilityTimeout = cdk.Duration.seconds(lambdaTimeout.toSeconds() * 6);
    const ordersQueue = new sqs.Queue(this, 'OrdersQueue', {
      visibilityTimeout,
      deadLetterQueue: {
        queue: deadLetterQueue,
        maxReceiveCount: 3
      }
    });

    putOrderHandler.addEventSource(
      new sources.SqsEventSource(ordersQueue, {
        batchSize: 10, // default
        reportBatchItemFailures: true
      })
    );

    const ordersBus = new events.EventBus(this, 'OrdersBus', {});
    new events.Rule(this, 'OrderPlacedRule', {
      eventBus: ordersBus,
      eventPattern: {
        source: ['demo.orders'],
        detailType: ['OrderPlaced']
      },
      targets: [new targets.SqsQueue(ordersQueue)]
    });

    new cdk.CfnOutput(this, 'TableName', { value: table.tableName });
    new cdk.CfnOutput(this, 'FunctionName', { value: putOrderHandler.functionName });
    new cdk.CfnOutput(this, 'OrdersQueueUrl', { value: ordersQueue.queueUrl });
    new cdk.CfnOutput(this, 'DlqUrl', { value: deadLetterQueue.queueUrl });
    new cdk.CfnOutput(this, 'EventBusName', { value: ordersBus.eventBusName });
  }
}
