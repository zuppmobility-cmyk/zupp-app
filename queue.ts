import { SQSClient, SendMessageCommand, ReceiveMessageCommand, DeleteMessageCommand } from "@aws-sdk/client-sqs";

const AWS_REGION = process.env.AWS_REGION || "sa-east-1"; // São Paulo por padrão
const SQS_QUEUE_URL = process.env.SQS_QUEUE_URL;
const AWS_ACCESS_KEY_ID = process.env.AWS_ACCESS_KEY_ID;
const AWS_SECRET_ACCESS_KEY = process.env.AWS_SECRET_ACCESS_KEY;

let sqsClient: SQSClient | null = null;
let sqsAvailable = false;

if (SQS_QUEUE_URL && AWS_ACCESS_KEY_ID && AWS_SECRET_ACCESS_KEY) {
  try {
    sqsClient = new SQSClient({
      region: AWS_REGION,
      credentials: {
        accessKeyId: AWS_ACCESS_KEY_ID,
        secretAccessKey: AWS_SECRET_ACCESS_KEY,
      },
    });
    sqsAvailable = true;
    console.log(`[SQS] Cliente configurado — região ${AWS_REGION}`);
  } catch (err) {
    console.warn("[SQS] Falha ao configurar cliente:", err);
    sqsAvailable = false;
  }
} else {
  console.log("[SQS] Credenciais AWS não configuradas — usando fila em memória");
}

// ─── Fila em memória como fallback ───────────────────────────────────────────
interface QueueMessage<T = unknown> {
  messageId: string;
  receiptHandle: string;
  body: T;
}

const memoryQueue: QueueMessage[] = [];

// ─── Interface pública da fila ────────────────────────────────────────────────

export interface RideRequestPayload {
  rideId: string;
  passengerId: string;
  origin: string;
  destination: string;
  vehicleType: string;
  paymentMethod: string;
  fare: number | null;
  lat?: number;
  lng?: number;
  createdAt: string;
}

export interface QueueResult {
  success: boolean;
  messageId?: string;
  error?: string;
  source: "sqs" | "memory";
}

export async function publishRideRequest(payload: RideRequestPayload): Promise<QueueResult> {
  const body = JSON.stringify({ type: "RIDE_REQUEST", payload, timestamp: new Date().toISOString() });

  if (sqsAvailable && sqsClient && SQS_QUEUE_URL) {
    try {
      const cmd = new SendMessageCommand({
        QueueUrl: SQS_QUEUE_URL,
        MessageBody: body,
        MessageGroupId: "ride-requests", // para FIFO queues
        MessageDeduplicationId: payload.rideId,
      });
      const result = await sqsClient.send(cmd);
      console.log(`[SQS] Corrida ${payload.rideId} publicada — MessageId: ${result.MessageId}`);
      return { success: true, messageId: result.MessageId, source: "sqs" };
    } catch (err: any) {
      console.warn("[SQS] Falha ao publicar, usando fila em memória:", err.message);
    }
  }

  // Fallback: fila em memória
  const messageId = `mem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  memoryQueue.push({
    messageId,
    receiptHandle: messageId,
    body: JSON.parse(body),
  });
  console.log(`[Queue] Corrida ${payload.rideId} enfileirada localmente (${memoryQueue.length} na fila)`);
  return { success: true, messageId, source: "memory" };
}

export async function receiveRideRequests(maxMessages = 5): Promise<QueueMessage<RideRequestPayload>[]> {
  if (sqsAvailable && sqsClient && SQS_QUEUE_URL) {
    try {
      const cmd = new ReceiveMessageCommand({
        QueueUrl: SQS_QUEUE_URL,
        MaxNumberOfMessages: maxMessages,
        WaitTimeSeconds: 2,
      });
      const result = await sqsClient.send(cmd);
      return (result.Messages || []).map(m => ({
        messageId: m.MessageId!,
        receiptHandle: m.ReceiptHandle!,
        body: JSON.parse(m.Body!).payload as RideRequestPayload,
      }));
    } catch (err: any) {
      console.warn("[SQS] Falha ao receber mensagens:", err.message);
    }
  }

  // Fallback: retorna mensagens da fila local
  const msgs = memoryQueue.splice(0, maxMessages);
  return msgs.map(m => ({ ...m, body: (m.body as any).payload as RideRequestPayload }));
}

export async function deleteQueueMessage(receiptHandle: string): Promise<void> {
  if (sqsAvailable && sqsClient && SQS_QUEUE_URL && !receiptHandle.startsWith("mem-")) {
    try {
      await sqsClient.send(new DeleteMessageCommand({
        QueueUrl: SQS_QUEUE_URL,
        ReceiptHandle: receiptHandle,
      }));
    } catch (err: any) {
      console.warn("[SQS] Falha ao deletar mensagem:", err.message);
    }
  }
  // Fallback: já removido do array em receiveRideRequests
}

export function isQueueConnected(): boolean {
  return sqsAvailable;
}

export function getQueueStats() {
  return {
    provider: sqsAvailable ? "AWS SQS" : "Memory Queue",
    region: sqsAvailable ? AWS_REGION : null,
    queueUrl: sqsAvailable ? SQS_QUEUE_URL : null,
    memoryQueueSize: memoryQueue.length,
  };
}
