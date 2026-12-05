import { connection } from "next/server";
import { safeEqual } from "@/lib/whatsapp/webhook";
import { processQueue } from "@/lib/whatsapp/queue";

/**
 * For serverless hosts where nothing runs between requests (QUEUE_MODE=cron):
 * call this every minute with "Authorization: Bearer <CRON_SECRET>" (Vercel Cron sends it for you).
 */
export async function GET(request: Request) {
  await connection(); // never prerendered: every call must run the queue
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return new Response("Not found", { status: 404 });
  return Response.json(await processQueue({ maxMs: 50_000 }));
}
