import * as cdk from 'aws-cdk-lib/core';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { AwsCdkEventdrivenDemoStack } from '../lib/aws-cdk-eventdriven-demo-stack';

const template = Template.fromStack(new AwsCdkEventdrivenDemoStack(new cdk.App(), 'Test'));

test('Table has orderId as HASH-Key and PAY_PER_REQUEST', () => {
  template.hasResourceProperties('AWS::DynamoDB::GlobalTable', {
    BillingMode: 'PAY_PER_REQUEST',
    KeySchema: [
      {
        AttributeName: 'orderId',
        KeyType: 'HASH'
      }
    ]
  });
  template.resourceCountIs('AWS::DynamoDB::GlobalTable', 1);
});

test('Order queue has VisibilityTimeout of 60 and RedrivePolicy has maxReceiveCount: 3', () => {
  template.hasResourceProperties('AWS::SQS::Queue', {
    VisibilityTimeout: 60,
    RedrivePolicy: {
      maxReceiveCount: 3
    }
  });
  template.resourceCountIs('AWS::SQS::Queue', 2);
});

test('Order rule filters for demo.orders / OrderPlaced', () => {
  template.hasResourceProperties('AWS::Events::Rule', {
    EventPattern: {
      source: ['demo.orders'],
      'detail-type': ['OrderPlaced']
    }
  });
  template.resourceCountIs('AWS::Events::Rule', 1);
});

test('EventBridge may send messages to the orders queue', () => {
  template.hasResourceProperties('AWS::SQS::QueuePolicy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Effect: 'Allow',
          Principal: { Service: 'events.amazonaws.com' },
          Action: Match.arrayWith(['sqs:SendMessage']),
          Condition: { ArnEquals: { 'aws:SourceArn': Match.anyValue() } }
        })
      ])
    }
  });
});

test('event source reports partial batch failures', () => {
  template.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
    FunctionResponseTypes: ['ReportBatchItemFailures']
  });
});
