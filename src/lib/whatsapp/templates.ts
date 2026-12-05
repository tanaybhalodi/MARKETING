/** Reading Meta message templates and filling their variables. Pure: shared by the UI, the queue and tests. */

export type HeaderFormat = "NONE" | "TEXT" | "IMAGE" | "DOCUMENT" | "VIDEO" | "LOCATION";

export type TemplateInfo = {
  headerFormat: HeaderFormat;
  body: string;
  vars: string[]; // "1","2" for positional templates, names for named ones, in body order
  named: boolean;
  unsupported: string | null; // why this app can't send it, if so
};

type Component = { type?: string; format?: string; text?: string; buttons?: { type?: string; url?: string }[] };

export function templateInfo(components: unknown): TemplateInfo {
  const list = (Array.isArray(components) ? components : []) as Component[];
  const header = list.find((c) => c.type === "HEADER");
  const body = list.find((c) => c.type === "BODY");
  const buttons = list.find((c) => c.type === "BUTTONS")?.buttons ?? [];
  const found = [...new Set([...(body?.text ?? "").matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]))];
  const named = found.some((v) => !/^\d+$/.test(v));
  const vars = named ? found : found.sort((a, b) => Number(a) - Number(b));
  let unsupported: string | null = null;
  if (header?.format === "TEXT" && /\{\{/.test(header.text ?? "")) unsupported = "It has a variable in the header text.";
  if (header?.format === "LOCATION") unsupported = "It has a location header.";
  if (buttons.some((b) => /\{\{/.test(b.url ?? "") || ["COPY_CODE", "FLOW", "OTP", "CATALOG", "MPM"].includes(b.type ?? ""))) unsupported = "It has buttons that need values.";
  if (list.some((c) => c.type === "CAROUSEL" || c.type === "LIMITED_TIME_OFFER")) unsupported = "Carousel and offer templates are not supported.";
  return { headerFormat: (header?.format as HeaderFormat) ?? "NONE", body: body?.text ?? "", vars, named, unsupported };
}

export const needsMedia = (info: TemplateInfo) => ["IMAGE", "DOCUMENT", "VIDEO"].includes(info.headerFormat);

/** Template values may not contain line breaks, tabs or long runs of spaces, and may not be empty. */
export const cleanParam = (v: string) => v.replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim() || "-";

/** What fills a template variable for each recipient. */
export type VarSource = "dealer_name" | "company_name" | "amount" | "bills" | "city" | "signature" | "custom";
export type TemplateVar = { source: VarSource; text?: string };
/** An API send: which approved template, what fills each variable, and the header file if it has one. */
export type ApiChoice = { templateId: string; vars: TemplateVar[]; headerMediaId?: string | null };

export const VAR_SOURCES: { value: VarSource; label: string; reminderOnly?: boolean }[] = [
  { value: "dealer_name", label: "Dealer name" },
  { value: "company_name", label: "Company name" },
  { value: "amount", label: "Outstanding amount", reminderOnly: true },
  { value: "bills", label: "Bill list (one line)", reminderOnly: true },
  { value: "city", label: "City" },
  { value: "signature", label: "Company signature" },
  { value: "custom", label: "Fixed text…" },
];

export function resolveParams(vars: TemplateVar[], values: Partial<Record<VarSource, string>>) {
  return vars.map((v) => cleanParam(v.source === "custom" ? (v.text ?? "") : (values[v.source] ?? "")));
}

export function renderTemplateBody(info: TemplateInfo, params: string[]) {
  return info.body.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) => {
    const i = info.vars.indexOf(k);
    return i >= 0 ? (params[i] ?? m) : m;
  });
}

/** The "components" part of a Cloud API template message. */
export function templateComponents(info: TemplateInfo, params: string[], media?: { id: string; fileName: string }) {
  const components: object[] = [];
  if (needsMedia(info) && media) {
    const type = info.headerFormat.toLowerCase();
    components.push({ type: "header", parameters: [{ type, [type]: type === "document" ? { id: media.id, filename: media.fileName } : { id: media.id } }] });
  }
  if (info.vars.length) {
    components.push({
      type: "body",
      parameters: info.vars.map((name, i) => ({ type: "text", text: params[i] ?? "-", ...(info.named ? { parameter_name: name } : {}) })),
    });
  }
  return components;
}
