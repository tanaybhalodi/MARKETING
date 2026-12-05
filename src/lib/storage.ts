import "server-only";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";

// Local disk by default; any S3-compatible bucket (AWS S3, Cloudflare R2, DigitalOcean Spaces) when S3_BUCKET is set.
const LOCAL_ROOT = path.resolve(/*turbopackIgnore: true*/ process.env.UPLOAD_DIR || "storage");
const s3 = process.env.S3_BUCKET
  ? {
      bucket: process.env.S3_BUCKET,
      endpoint: (process.env.S3_ENDPOINT || `https://s3.${process.env.S3_REGION || "ap-south-1"}.amazonaws.com`).replace(/\/$/, ""),
      client: new AwsClient({
        accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
        region: process.env.S3_REGION || "auto",
        service: "s3",
      }),
    }
  : null;

const objectUrl = (key: string) => `${s3!.endpoint}/${s3!.bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;

function localPath(key: string) {
  const p = path.resolve(LOCAL_ROOT, key);
  if (!p.startsWith(LOCAL_ROOT + path.sep)) throw new Error("Invalid storage key");
  return p;
}

/** Allowed uploads and the type each is served as; the extension decides, never the browser's claim. */
export const MEDIA_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".pdf": "application/pdf",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".csv": "text/csv",
};

const SIGNATURES: [type: string, bytes: number[]][] = [
  ["image/jpeg", [0xff, 0xd8, 0xff]],
  ["image/png", [0x89, 0x50, 0x4e, 0x47]],
  ["application/pdf", [0x25, 0x50, 0x44, 0x46]], // %PDF
  ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", [0x50, 0x4b]], // zip
  ["application/vnd.ms-excel", [0xd0, 0xcf, 0x11, 0xe0]],
];

/** True when the file's first bytes match its type (CSV is plain text and has no signature). */
export function contentMatches(type: string, data: Uint8Array) {
  const sig = SIGNATURES.find(([t]) => t === type)?.[1];
  return !sig || sig.every((b, i) => data[i] === b);
}

export const newKey = (fileName: string) => `uploads/${randomUUID()}${path.extname(fileName).toLowerCase()}`;

export async function putFile(key: string, data: Uint8Array, contentType: string) {
  if (s3) {
    const res = await s3.client.fetch(objectUrl(key), { method: "PUT", body: new Uint8Array(data), headers: { "Content-Type": contentType } });
    if (!res.ok) throw new Error(`Saving the file to storage failed (${res.status}).`);
    return;
  }
  const p = localPath(key);
  await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(p), { recursive: true });
  await fs.writeFile(/*turbopackIgnore: true*/ p, data);
}

export async function getFile(key: string): Promise<Uint8Array> {
  if (s3) {
    const res = await s3.client.fetch(objectUrl(key));
    if (!res.ok) throw new Error(`Reading the file from storage failed (${res.status}).`);
    return new Uint8Array(await res.arrayBuffer());
  }
  // Uploads are runtime data, not build input: keep them out of the deployment trace.
  return fs.readFile(/*turbopackIgnore: true*/ localPath(key));
}

export async function deleteFile(key: string) {
  if (s3) await s3.client.fetch(objectUrl(key), { method: "DELETE" });
  else await fs.rm(/*turbopackIgnore: true*/ localPath(key), { force: true });
}
