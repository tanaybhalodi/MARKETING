import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getFile } from "@/lib/storage";

/** Media files are private: served only to signed-in users. ?download=1 forces a download. */
export async function GET(request: Request, { params }: RouteContext<"/api/media/[id]">) {
  await requireUser();
  const { id } = await params;
  const file = await db.mediaFile.findUnique({ where: { id } });
  if (!file) return new Response("Not found", { status: 404 });
  const data = await getFile(file.storageKey);
  const inline = !new URL(request.url).searchParams.has("download") && (file.mimeType.startsWith("image/") || file.mimeType === "application/pdf");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "Cache-Control": "private, max-age=3600",
    },
  });
}
