# aws-cdk-eventdriven-demo

Event-driven order pipeline on AWS, defined with AWS CDK (TypeScript): The project shows the interaction between the
producer, EventBridge, Queue, DeadLetterQueue, Lambda and DynamoDB.

## Architecture

```mermaid
flowchart LR
    P[Producer] -->|OrderPlaced| B[(EventBridge<br/>OrdersBus)]
    B -->|OrderPlacedRule| Q[SQS<br/>OrdersQueue]
    Q --> L[Lambda<br/>PutOrderHandler]
    Q -.->|after 3 failed receives| D[SQS<br/>OrdersDlq]
    L --> T[(DynamoDB<br/>OrdersTable)]
```

## Design decisions

| Decision                                     | Why                                                                                                                                                                                                                                                                                        |
|----------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| EventBridge in front of SQS                  | EventBridge routes and SQS buffers messages.                                                                                                                                                                                                                                               |
| Dead-letter queue, maxReceiveCount 3         | Messages that fail three times are moved aside instead of being retried forever.                                                                                                                                                                                                           |
| Visibility timeout = 6 × Lambda timeout      | If the timeout is shorter than the Lambda run time, the message becomes visible again and is processed twice.                                                                                                                                                                              |
| Partial batch response                       | Only incorrect messages are repeated, valid messages are not processed multiple times                                                                                                                                                                                                      |
| `grant*` methods instead of hand-written IAM | table.grantWriteData() creates least-privilege IAM permissions only for this table. The SQS event source grants the consume permissions itself, so no extra grantConsumeMessages is needed.                                                                                                |
| Generated resource names                     | If a change forces a replacement (e.g. a new partition key), CloudFormation creates the new resource before deleting the old one – this only works with unique names. The stack can also be deployed several times per account, and names are passed as tokens instead of being hardcoded. |
| `RemovalPolicy.DESTROY`                      | Used for the demo; production should use RemovalPolicy.RETAIN.                                                                                                                                                                                                            |

## Project structure

```text
├── bin
│   └── aws-cdk-eventdriven-demo.ts           # Entry point of the CDK app
├── lambda
│   └── put-order.ts                          # Handler to write an order to DynamoDB
├── lib
│   └── aws-cdk-eventdriven-demo-stack.ts     # Stack with EventBus, Rule, Queues, Lambda and DynamoDB
└── test
    └── aws-cdk-eventdriven-demo.test.ts      # Tests
```

## Usage

### Prerequisites

- Node.js 20+
- AWS CLI v2, configured (`aws sts get-caller-identity` works)
- CDK bootstrapped once per account/region: `npx cdk bootstrap`
- jq (command-line JSON processor)

### Install and test

```bash
npm ci
npm test
npx cdk synth
```

### Deploy

```bash
npx cdk deploy --outputs-file outputs.json
```

### Send an event

```bash
BUS=$(jq -r '.AwsCdkEventdrivenDemoStack.EventBusName' outputs.json)
TABLE=$(jq -r '.AwsCdkEventdrivenDemoStack.TableName' outputs.json)

aws events put-events --entries "[{
  \"EventBusName\": \"$BUS\",
  \"Source\": \"demo.orders\",
  \"DetailType\": \"OrderPlaced\",
  \"Detail\": \"{\\\"orderId\\\":\\\"o-1\\\"}\"
}]"

aws dynamodb get-item --table-name "$TABLE" --key '{"orderId":{"S":"o-1"}}'
```

### Clean up

```bash
npx cdk destroy
```

## Testing

The tests verify the following points:

1. the Table key
2. the dead letter Queue
3. the rule pattern with source and detail type
4. event source reports partial batch failures
5. Queue Policy with SourceArn

The tests do not verify:

- the handler code. This should be done in a unit test.
- if the access rights are sufficient for the runtime environment
- if a real event fits the pattern and arrives 

The last two points should be done in an integration test.

## What I would change for production

- Separate dev and prod stacks, ideally in separate AWS accounts, via the stack env property.
- CloudWatch alarm should be activated for messages in the dead letter queue
- Rights for DynamoDB could be restricted to dynamodb:PutItem
- Deploy through a CI/CD pipeline instead of from a laptop: run tests and cdk diff on every pull request, deploy after
  merge. The pipeline assumes an AWS role via OIDC, so no long-lived access keys are stored.

## Cost

Running a few test events stays within the AWS Free Tier or costs fractions of a cent (Lambda, SQS and DynamoDB
on-demand; EventBridge charges per custom event).

Run `npx cdk destroy` after testing.

The CDKToolkit bootstrap stack and its asset bucket remain; they hold only a few KB.

Setting a budget alert is recommended.