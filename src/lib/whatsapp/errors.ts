/** How the send queue reacts to a failed Cloud API call. Pure, so it is unit tested. */
export type Failure =
  | { kind: "retry"; message: string; delayMs: number } // temporary: try again later
  | { kind: "wait"; message: string } // setup problem (token, number): hold every message until it is fixed
  | { kind: "permanent"; message: string; optOut?: boolean } // this message will never go through as is
  | { kind: "uncertain"; message: string }; // the request may have reached WhatsApp: never resend automatically

export type GraphError = { code?: number; error_subcode?: number; message?: string; error_user_msg?: string; error_data?: { details?: string } };

const RETRY: Record<number, [string, number]> = {
  130429: ["WhatsApp throughput limit reached", 30_000],
  131056: ["Too many messages to this number in a short time", 60_000],
  80007: ["WhatsApp account rate limit reached", 60_000],
  4: ["App request limit reached", 60_000],
  613: ["Rate limit reached", 60_000],
  131016: ["WhatsApp service temporarily unavailable", 30_000],
  131000: ["Something went wrong at WhatsApp", 30_000],
  1: ["Temporary WhatsApp API error", 30_000],
  2: ["WhatsApp API temporarily unavailable", 30_000],
};

const WAIT: Record<number, string> = {
  190: "The access token is invalid or expired. Update it in Settings → WhatsApp.",
  10: "The access token lacks permission for WhatsApp messages.",
  200: "The access token lacks permission for WhatsApp messages.",
  133010: "The WhatsApp phone number is not registered.",
  368: "The WhatsApp account is temporarily blocked for policy reasons.",
  131031: "The WhatsApp business account is locked.",
};

const PERMANENT: Record<number, string> = {
  131026: "Message undeliverable: the number may not be on WhatsApp",
  131047: "More than 24 hours since the dealer last replied; only templates can be sent",
  131049: "WhatsApp did not deliver this marketing message to keep engagement healthy",
  131050: "The dealer has stopped receiving marketing messages from you",
  131048: "Blocked by WhatsApp's spam limit; check your number's quality rating",
  131051: "Unsupported message type",
  131052: "The media file could not be downloaded",
  131053: "The media file could not be uploaded",
  132000: "The number of template variables does not match the template",
  132001: "The template does not exist in this language",
  132005: "Template text is too long after filling the variables",
  132007: "Template content breaks WhatsApp policy",
  132012: "A template variable has the wrong format",
  132015: "The template is paused because of low quality",
  132016: "The template is disabled",
  132068: "The flow in the template is blocked",
  132069: "The flow in the template is throttled",
};

export function classifyGraphError(httpStatus: number, err: GraphError | undefined): Failure {
  const code = err?.code;
  const detail = err?.error_data?.details || err?.error_user_msg || err?.message || `HTTP ${httpStatus}`;
  const label = (text: string) => `${code ? `(${code}) ` : ""}${text}${detail && !text.includes(detail) ? `: ${detail}` : ""}`;
  if (code !== undefined && RETRY[code]) return { kind: "retry", message: label(RETRY[code][0]), delayMs: RETRY[code][1] };
  if (code !== undefined && WAIT[code]) return { kind: "wait", message: label(WAIT[code]) };
  if (code !== undefined && PERMANENT[code]) return { kind: "permanent", message: label(PERMANENT[code]), optOut: code === 131050 };
  if (httpStatus >= 500 || httpStatus === 429) return { kind: "retry", message: label("WhatsApp API error"), delayMs: 30_000 };
  return { kind: "permanent", message: label("Rejected by WhatsApp") };
}

/** fetch threw. Before any byte left (DNS, refused) it is safe to retry; after (timeout, reset) it may have been sent. */
export function classifyNetworkError(e: unknown): Failure {
  const name = (e as Error)?.name ?? "";
  const code = ((e as { cause?: { code?: string } })?.cause?.code ?? "") as string;
  if (["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "UND_ERR_CONNECT_TIMEOUT"].includes(code)) {
    return { kind: "retry", message: `Could not reach WhatsApp (${code})`, delayMs: 30_000 };
  }
  return { kind: "uncertain", message: `No answer from WhatsApp (${code || name || "network error"}); it may or may not have been sent` };
}

/** Back off 30 s, 1, 2, 4 … minutes, at most 30 minutes; never sooner than the API asked. */
export const retryDelay = (attempt: number, minimum: number) => Math.min(30 * 60_000, Math.max(minimum, 30_000 * 2 ** Math.max(0, attempt - 1)));

export const MAX_ATTEMPTS = 5;
