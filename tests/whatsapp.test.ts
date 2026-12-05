import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { classifyGraphError, classifyNetworkError, retryDelay } from "@/lib/whatsapp/errors";
import { cleanParam, renderTemplateBody, resolveParams, templateComponents, templateInfo } from "@/lib/whatsapp/templates";
import { consentKeyword, nextStatus, verifySignature } from "@/lib/whatsapp/webhook";

describe("Cloud API errors", () => {
  it("retries rate limits and temporary failures", () => {
    expect(classifyGraphError(400, { code: 130429, message: "Rate limit hit" })).toMatchObject({ kind: "retry", delayMs: 30_000 });
    expect(classifyGraphError(400, { code: 131056 })).toMatchObject({ kind: "retry", delayMs: 60_000 });
    expect(classifyGraphError(503, undefined).kind).toBe("retry");
  });

  it("holds the queue on setup problems instead of failing every message", () => {
    expect(classifyGraphError(401, { code: 190, message: "Error validating access token" })).toMatchObject({ kind: "wait" });
  });

  it("fails messages that will never go through, and spots marketing opt-outs", () => {
    expect(classifyGraphError(400, { code: 131026, error_data: { details: "Receiver is incapable of receiving this message" } })).toEqual({
      kind: "permanent",
      message: "(131026) Message undeliverable: the number may not be on WhatsApp: Receiver is incapable of receiving this message",
      optOut: false,
    });
    expect(classifyGraphError(400, { code: 131050 })).toMatchObject({ kind: "permanent", optOut: true });
    expect(classifyGraphError(400, { code: 100, message: "Invalid parameter" }).kind).toBe("permanent");
  });

  it("only retries network errors that happened before the request left", () => {
    const refused = Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
    expect(classifyNetworkError(refused).kind).toBe("retry");
    const timeout = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    expect(classifyNetworkError(timeout).kind).toBe("uncertain");
  });

  it("backs off exponentially with a cap", () => {
    expect([1, 2, 3, 4].map((a) => retryDelay(a, 0))).toEqual([30_000, 60_000, 120_000, 240_000]);
    expect(retryDelay(1, 60_000)).toBe(60_000);
    expect(retryDelay(20, 0)).toBe(30 * 60_000);
  });
});

describe("webhooks", () => {
  const secret = "app-secret";
  const body = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [{ id: "wamid.1", status: "delivered" }] } }] }] });
  const sign = (b: string, s = secret) => `sha256=${createHmac("sha256", s).update(b).digest("hex")}`;

  it("accepts only bodies signed with the app secret", () => {
    expect(verifySignature(body, sign(body), secret)).toBe(true);
    expect(verifySignature(body, sign(body, "other"), secret)).toBe(false);
    expect(verifySignature(body + " ", sign(body), secret)).toBe(false);
    expect(verifySignature(body, null, secret)).toBe(false);
    expect(verifySignature(body, sign(body), "")).toBe(false);
  });

  it("only moves statuses forward when webhooks arrive out of order", () => {
    expect(nextStatus("ACCEPTED", "sent")).toBe("SENT");
    expect(nextStatus("SENT", "read")).toBe("READ");
    expect(nextStatus("READ", "delivered")).toBeNull();
    expect(nextStatus("DELIVERED", "failed")).toBeNull();
    expect(nextStatus("ACCEPTED", "failed")).toBe("FAILED");
    expect(nextStatus("FAILED", "delivered")).toBe("DELIVERED");
  });

  it("recognises consent keywords", () => {
    expect(consentKeyword(" STOP ")).toBe("STOP");
    expect(consentKeyword("Stop promotions")).toBe("STOP");
    expect(consentKeyword("start")).toBe("START");
    expect(consentKeyword("please stop by tomorrow")).toBeNull();
  });
});

describe("templates", () => {
  const reminder = [
    { type: "BODY", text: "Dear {{1}}, your outstanding with {{2}} is ₹{{3}}. Bills: {{4}}" },
    { type: "FOOTER", text: "Reply STOP to opt out" },
  ];
  const priceList = [
    { type: "HEADER", format: "DOCUMENT" },
    { type: "BODY", text: "Hello {{dealer_name}}, our new price list is attached." },
  ];

  it("reads variables and header type", () => {
    expect(templateInfo(reminder)).toMatchObject({ headerFormat: "NONE", vars: ["1", "2", "3", "4"], named: false, unsupported: null });
    expect(templateInfo(priceList)).toMatchObject({ headerFormat: "DOCUMENT", vars: ["dealer_name"], named: true });
    expect(templateInfo([{ type: "BUTTONS", buttons: [{ type: "URL", url: "https://x.in/{{1}}" }] }]).unsupported).toMatch(/buttons/);
  });

  it("cleans values WhatsApp would reject", () => {
    expect(cleanParam("1)\nBill - 585\tA      B")).toBe("1) Bill - 585 A   B");
    expect(cleanParam("  ")).toBe("-");
  });

  it("builds positional and named parameters with the header file", () => {
    const params = resolveParams([{ source: "dealer_name" }, { source: "company_name" }, { source: "amount" }, { source: "custom", text: "see below" }], {
      dealer_name: "SHUBHAM ENTERPRISE",
      company_name: "Ahmedabad Home Appliances",
      amount: "3,92,060",
    });
    const info = templateInfo(reminder);
    expect(renderTemplateBody(info, params)).toBe("Dear SHUBHAM ENTERPRISE, your outstanding with Ahmedabad Home Appliances is ₹3,92,060. Bills: see below");
    expect(templateComponents(info, params)).toEqual([{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }]);
    expect(templateComponents(templateInfo(priceList), ["Mohan Watch"], { id: "m1", fileName: "LED.pdf" })).toEqual([
      { type: "header", parameters: [{ type: "document", document: { id: "m1", filename: "LED.pdf" } }] },
      { type: "body", parameters: [{ type: "text", text: "Mohan Watch", parameter_name: "dealer_name" }] },
    ]);
  });
});
