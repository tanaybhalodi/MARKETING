import path from "node:path";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getFile, MEDIA_TYPES } from "@/lib/storage";

export async function GET(_: Request, { params }: RouteContext<"/api/logo/[id]">) {
  await requireUser();
  const { id } = await params;
  const company = await db.company.findUnique({ where: { id }, select: { logoKey: true } });
  if (!company?.logoKey) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(await getFile(company.logoKey)), {
    headers: { "Content-Type": MEDIA_TYPES[path.extname(company.logoKey)] ?? "application/octet-stream", "Cache-Control": "private, max-age=300" },
  });
}
