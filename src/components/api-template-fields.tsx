"use client";

import Link from "next/link";
import { Field, Input } from "./ui/input";
import { Notice } from "./ui/misc";
import { Select } from "./ui/select";
import { type ApiChoice, needsMedia, templateInfo, type TemplateVar, VAR_SOURCES, type VarSource } from "@/lib/whatsapp/templates";

export type TemplateOption = { id: string; name: string; language: string; category: string; components: unknown };
export type MediaOption = { id: string; title: string; mimeType: string };
export type { ApiChoice };

const REMINDER_DEFAULTS: VarSource[] = ["dealer_name", "company_name", "amount", "bills", "signature"];
const MARKETING_DEFAULTS: VarSource[] = ["dealer_name", "custom", "custom", "custom"];

/** True when every part the chosen template needs has been filled in. */
export function apiChoiceReady(choice: ApiChoice | null, templates: TemplateOption[]) {
  const t = templates.find((x) => x.id === choice?.templateId);
  if (!choice || !t) return false;
  const info = templateInfo(t.components);
  if (info.unsupported || choice.vars.length !== info.vars.length) return false;
  if (choice.vars.some((v) => v.source === "custom" && !v.text?.trim())) return false;
  return !needsMedia(info) || !!choice.headerMediaId;
}

export function ApiTemplateFields({ templates, media, value, onChange, reminder }: { templates: TemplateOption[]; media: MediaOption[]; value: ApiChoice | null; onChange: (v: ApiChoice) => void; reminder?: boolean }) {
  if (!templates.length) {
    return (
      <Notice tone="amber">
        No approved templates yet. Create one in WhatsApp Manager, then press <b>Sync templates</b> in{" "}
        <Link href="/settings?tab=whatsapp" className="underline">
          Settings
        </Link>
        . WhatsApp only allows business-started messages from approved templates.
      </Notice>
    );
  }
  const template = templates.find((t) => t.id === value?.templateId);
  const info = template ? templateInfo(template.components) : null;
  const sources = VAR_SOURCES.filter((s) => reminder || !s.reminderOnly);
  const pick = (templateId: string) => {
    const t = templates.find((x) => x.id === templateId)!;
    const defaults = reminder ? REMINDER_DEFAULTS : MARKETING_DEFAULTS;
    onChange({ templateId, vars: templateInfo(t.components).vars.map((_, i) => ({ source: defaults[i] ?? "custom" })), headerMediaId: null });
  };
  const setVar = (i: number, patch: Partial<TemplateVar>) => value && onChange({ ...value, vars: value.vars.map((v, j) => (j === i ? { ...v, ...patch } : v)) });
  const headerMedia = info ? media.filter((m) => (info.headerFormat === "IMAGE" ? /^image\/(jpeg|png)$/.test(m.mimeType) : !m.mimeType.startsWith("image/"))) : [];

  return (
    <div className="grid gap-4">
      <Field label="Approved template">
        <Select
          value={value?.templateId ?? ""}
          onValueChange={pick}
          placeholder="Choose a template"
          options={templates.map((t) => ({ value: t.id, label: `${t.name} · ${t.language} · ${t.category.toLowerCase()}` }))}
        />
      </Field>
      {info && (
        <>
          <div className="whitespace-pre-wrap rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-[13px] leading-relaxed text-zinc-700">{info.body || "(no body text)"}</div>
          {info.unsupported && <Notice tone="red">{info.unsupported} Choose another template.</Notice>}
          {!info.unsupported &&
            value?.vars.map((v, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[6rem_1fr_1fr] sm:items-center">
                <span className="font-mono text-xs text-zinc-500">{`{{${info.vars[i]}}}`}</span>
                <Select aria-label={`Value for {{${info.vars[i]}}}`} value={v.source} onValueChange={(s) => setVar(i, { source: s as VarSource })} options={sources} />
                {v.source === "custom" ? <Input aria-label="Fixed text" value={v.text ?? ""} onChange={(e) => setVar(i, { text: e.target.value })} placeholder="Text for every dealer" /> : <span />}
              </div>
            ))}
          {!info.unsupported && needsMedia(info) && (
            <Field label={info.headerFormat === "IMAGE" ? "Header image" : info.headerFormat === "DOCUMENT" ? "Header document" : "Header video"} hint="Sent at the top of the template message. Add files in the Media Library.">
              {info.headerFormat === "VIDEO" ? (
                <Notice tone="red">Video headers are not supported. Choose another template.</Notice>
              ) : (
                <Select
                  value={value?.headerMediaId ?? ""}
                  onValueChange={(headerMediaId) => value && onChange({ ...value, headerMediaId })}
                  placeholder={headerMedia.length ? "Choose a file" : "No matching file in the Media Library"}
                  options={headerMedia.map((m) => ({ value: m.id, label: m.title }))}
                />
              )}
            </Field>
          )}
        </>
      )}
    </div>
  );
}
