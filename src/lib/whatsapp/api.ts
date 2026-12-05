import "server-only";
import { classifyGraphError, classifyNetworkError, type Failure, type GraphError } from "./errors";

// Override for testing against a local stand-in for the Graph API; Meta versions are supported for about two years.
const BASE = (process.env.WHATSAPP_GRAPH_URL || "https://graph.facebook.com/v23.0").replace(/\/$/, "");

export class WhatsAppError extends Error {
  constructor(public failure: Failure) {
    super(failure.message);
  }
}

type Creds = { accessToken: string };

async function graph<T>(creds: Creds, path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${creds.accessToken}`, ...(typeof init.body === "string" ? { "Content-Type": "application/json" } : {}) },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (e) {
    throw new WhatsAppError(classifyNetworkError(e));
  }
  const json = (await res.json().catch(() => ({}))) as { error?: GraphError };
  if (!res.ok) throw new WhatsAppError(classifyGraphError(res.status, json.error));
  return json as T;
}

export function sendTemplate(creds: Creds & { phoneNumberId: string }, m: { to: string; name: string; language: string; components: object[] }) {
  return graph<{ messages?: { id: string; message_status?: string }[] }>(creds, `${creds.phoneNumberId}/messages`, {
    method: "POST",
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: m.to,
      type: "template",
      template: { name: m.name, language: { code: m.language }, components: m.components },
    }),
  });
}

/** Uploads a file to WhatsApp and returns its media id (valid for 30 days). */
export async function uploadMedia(creds: Creds & { phoneNumberId: string }, file: { data: Uint8Array; mimeType: string; fileName: string }) {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", file.mimeType);
  form.set("file", new Blob([new Uint8Array(file.data)], { type: file.mimeType }), file.fileName);
  return (await graph<{ id: string }>(creds, `${creds.phoneNumberId}/media`, { method: "POST", body: form })).id;
}

export type RemoteTemplate = { name: string; language: string; status: string; category: string; components: unknown };

export async function listTemplates(creds: Creds & { wabaId: string }) {
  const all: RemoteTemplate[] = [];
  const query = "fields=name,language,status,category,components&limit=100";
  let after: string | undefined;
  for (let page = 0; page < 50; page++) {
    const res = await graph<{ data: RemoteTemplate[]; paging?: { next?: string; cursors?: { after?: string } } }>(
      creds,
      `${creds.wabaId}/message_templates?${query}${after ? `&after=${encodeURIComponent(after)}` : ""}`,
    );
    all.push(...res.data);
    after = res.paging?.next ? res.paging.cursors?.after : undefined;
    if (!after) break;
  }
  return all;
}

export function phoneInfo(creds: Creds & { phoneNumberId: string }) {
  return graph<{ display_phone_number?: string; verified_name?: string; quality_rating?: string }>(
    creds,
    `${creds.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`,
  );
}
