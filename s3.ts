import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import path from "path";
import fs from "fs";

const BUCKET = process.env.AWS_S3_BUCKET || "";
const REGION = process.env.AWS_REGION || "sa-east-1";
const CDN_URL = process.env.AWS_CLOUDFRONT_URL || "";

let s3Client: S3Client | null = null;

function getClient(): S3Client | null {
  if (!BUCKET || !process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) return null;
  if (!s3Client) {
    s3Client = new S3Client({
      region: REGION,
      credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
      },
    });
  }
  return s3Client;
}

export function isS3Configured(): boolean {
  return !!(BUCKET && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
}

export async function uploadToS3(
  fileBuffer: Buffer,
  originalName: string,
  mimeType: string,
  folder: string = "documents"
): Promise<string> {
  const client = getClient();
  if (!client) throw new Error("S3 não configurado");

  const ext = path.extname(originalName).toLowerCase();
  const key = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;

  await client.send(new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    Body: fileBuffer,
    ContentType: mimeType,
    ServerSideEncryption: "AES256",
  }));

  if (CDN_URL) return `${CDN_URL}/${key}`;
  return `https://${BUCKET}.s3.${REGION}.amazonaws.com/${key}`;
}

export async function deleteFromS3(url: string): Promise<void> {
  const client = getClient();
  if (!client) return;

  let key: string;
  if (CDN_URL && url.startsWith(CDN_URL)) {
    key = url.slice(CDN_URL.length + 1);
  } else {
    const match = url.match(/\.amazonaws\.com\/(.+)$/);
    if (!match) return;
    key = match[1];
  }

  await client.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}

export async function generatePresignedUploadUrl(
  folder: string,
  ext: string,
  mimeType: string,
  expiresIn: number = 300
): Promise<{ uploadUrl: string; fileUrl: string }> {
  const client = getClient();
  if (!client) throw new Error("S3 não configurado");

  const key = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const command = new PutObjectCommand({
    Bucket: BUCKET,
    Key: key,
    ContentType: mimeType,
    ServerSideEncryption: "AES256",
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn });
  const fileUrl = CDN_URL ? `${CDN_URL}/${key}` : `https://${BUCKET}.s3.${REGION}.amazonaws.com/${key}`;

  return { uploadUrl, fileUrl };
}

export function getS3Status() {
  return {
    configured: isS3Configured(),
    bucket: BUCKET || null,
    region: REGION,
    cdn: CDN_URL || null,
    provider: isS3Configured() ? "AWS S3" : "Disco Local (sem S3)",
  };
}
