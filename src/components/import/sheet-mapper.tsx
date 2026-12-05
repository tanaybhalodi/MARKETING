"use client";

import { CheckCircle2, FileSpreadsheet, TriangleAlert, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Card, CardHeader, Notice } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { autoMap, cellText, detectHeaderRow, type FieldDef, type Mapping } from "@/lib/import-fields";
import { cn, pluralize } from "@/lib/utils";

type RawSheet = { name: string; rows: string[][]; firstRow: number }; // firstRow: 0-based Excel row of rows[0]
type Sheet<S> = RawSheet & { headerRow: number; mapping: Mapping; settings: S; selected: boolean };

export type ImportRow = { sheet: string; row: number } & Record<string, string | number>;
export type ImportPayload<S> = { fileName: string; sheets: (S & { name: string; mapping: Record<string, string> })[]; rows: ImportRow[] };

type Props<S> = {
  fields: FieldDef[];
  savedMapping: (sheetName: string) => Record<string, string> | undefined;
  initialSettings: (sheet: { name: string; headers: string[] }) => S;
  missing: (mapping: Mapping, settings: S) => string[]; // what still blocks this sheet, shown next to it
  settingsEditor: (settings: S, change: (patch: Partial<S>) => void) => React.ReactNode;
  options?: React.ReactNode;
  busy: boolean;
  onSubmit: (payload: ImportPayload<S>) => void;
};

const MAX_FILE_MB = 25;
const colName = (i: number): string => (i >= 26 ? colName(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));
const dataRows = (s: RawSheet & { headerRow: number }) =>
  s.rows
    .slice(s.headerRow + 1)
    .map((cells, i) => ({ cells, row: s.firstRow + s.headerRow + 2 + i }))
    .filter((r) => r.cells.some((c) => c !== ""));

/** Steps 1–3 of every import: pick the Excel file, the sheets, and which column holds which field. */
export function SheetMapper<S>({ fields, savedMapping, initialSettings, missing, settingsEditor, options, busy, onSubmit }: Props<S>) {
  const [fileName, setFileName] = useState("");
  const [sheets, setSheets] = useState<Sheet<S>[]>([]);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const mapSheet = (raw: RawSheet, headerRow: number) => {
    const headers = raw.rows[headerRow] ?? [];
    const sample = dataRows({ ...raw, headerRow }).slice(0, 20).map((r) => r.cells);
    return autoMap(headers, sample, fields, savedMapping(raw.name));
  };

  async function load(file: File) {
    setError("");
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return setError("Choose an Excel file (.xlsx or .xls) or a .csv file.");
    if (file.size > MAX_FILE_MB * 1024 * 1024) return setError(`The file is larger than ${MAX_FILE_MB} MB.`);
    setReading(true);
    try {
      // shortcut: npm's xlsx 0.18.5 has known parsing advisories; files are parsed only in this browser, never on the server. Upgrade to the SheetJS CDN build (see README).
      const XLSX = await import("xlsx");
      const book = XLSX.read(await file.arrayBuffer(), { cellDates: true });
      const loaded = book.SheetNames.map((name): RawSheet => {
        const ws = book.Sheets[name];
        const rows = (XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "", blankrows: true }) as unknown[][]).map((r) => r.map(cellText));
        return { name, rows, firstRow: ws["!ref"] ? XLSX.utils.decode_range(ws["!ref"]).s.r : 0 };
      }).filter((s) => s.rows.some((r) => r.some(Boolean)));
      if (!loaded.length) throw new Error("empty");
      setFileName(file.name);
      setSheets(
        loaded.map((raw) => {
          const headerRow = detectHeaderRow(raw.rows, fields);
          const mapping = mapSheet(raw, headerRow);
          const settings = initialSettings({ name: raw.name, headers: raw.rows[headerRow] ?? [] });
          return { ...raw, headerRow, mapping, settings, selected: missing(mapping, settings).length === 0 };
        }),
      );
    } catch {
      setError("This file could not be read. Open it in Excel, save it as .xlsx and try again.");
    } finally {
      setReading(false);
    }
  }

  const update = (name: string, patch: (s: Sheet<S>) => Partial<Sheet<S>>) =>
    setSheets((all) =>
      all.map((s) => {
        if (s.name !== name) return s;
        const next = { ...s, ...patch(s) };
        // A sheet that stops being ready is unselected, so it can't be imported half-mapped.
        return missing(next.mapping, next.settings).length ? { ...next, selected: false } : next;
      }),
    );

  const selected = sheets.filter((s) => s.selected);

  function submit() {
    onSubmit({
      fileName,
      sheets: selected.map((s) => {
        const headers = s.rows[s.headerRow] ?? [];
        const mapping = Object.fromEntries(fields.flatMap((f) => (s.mapping[f.key] >= 0 && headers[s.mapping[f.key]]?.trim() ? [[f.key, headers[s.mapping[f.key]].trim()]] : [])));
        return { ...s.settings, name: s.name, mapping };
      }),
      rows: selected.flatMap((s) =>
        dataRows(s).map(({ cells, row }) => ({
          sheet: s.name,
          row,
          ...Object.fromEntries(fields.filter((f) => s.mapping[f.key] >= 0).map((f) => [f.key, cells[s.mapping[f.key]] ?? ""])),
        })),
      ),
    });
  }

  return (
    <div className="grid gap-5">
      <Card>
        <CardHeader title="1. Excel file" description="Excel (.xlsx, .xls) or CSV. Workbooks with several sheets are fine." />
        <div className="p-4">
          {fileName ? (
            <div className="flex flex-wrap items-center gap-3">
              <FileSpreadsheet className="size-5 text-emerald-600" />
              <span className="font-medium">{fileName}</span>
              <span className="text-zinc-500">{pluralize(sheets.length, "sheet")}</span>
              <Button variant="outline" size="sm" className="ml-auto" onClick={() => input.current?.click()}>
                Choose another file
              </Button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const f = e.dataTransfer.files[0];
                if (f) load(f);
              }}
              className={cn(
                "flex w-full flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-10 text-center transition-colors",
                dragging ? "border-zinc-500 bg-zinc-50" : "border-zinc-300 hover:bg-zinc-50",
              )}
            >
              <Upload className="size-5 text-zinc-500" />
              <span className="font-medium">{reading ? "Reading the file…" : "Drop the file here or click to choose"}</span>
              <span className="text-xs text-zinc-500">Nothing is saved until you confirm the preview.</span>
            </button>
          )}
          <input
            ref={input}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) load(f);
              e.target.value = "";
            }}
          />
          {error && (
            <Notice tone="red" className="mt-3">
              {error}
            </Notice>
          )}
        </div>
      </Card>

      {sheets.length > 0 && (
        <Card>
          <CardHeader title="2. Sheets to import" description="Choose the sheets and set what applies to each one." />
          <ul className="divide-y divide-zinc-100">
            {sheets.map((s) => {
              const blockers = missing(s.mapping, s.settings);
              return (
                <li key={s.name} className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center">
                  <label className="flex min-w-0 flex-1 items-start gap-3">
                    <Checkbox
                      className="mt-0.5"
                      checked={s.selected}
                      disabled={blockers.length > 0}
                      onCheckedChange={(on) => update(s.name, () => ({ selected: on === true }))}
                      aria-label={`Import sheet ${s.name}`}
                    />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{s.name}</span>
                      <span className="mt-0.5 flex items-center gap-1 text-xs text-zinc-500">
                        {pluralize(dataRows(s).length, "row")} ·{" "}
                        {blockers.length ? (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <TriangleAlert className="size-3.5" /> {blockers.join(", ")}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="size-3.5" /> Ready
                          </span>
                        )}
                      </span>
                    </span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">{settingsEditor(s.settings, (patch) => update(s.name, (cur) => ({ settings: { ...cur.settings, ...patch } })))}</div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {sheets.length > 0 && (
        <Card>
          <CardHeader title="3. Columns" description="Columns were matched by their headings. Change any that are wrong; the choice is remembered for next time." />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-100 bg-zinc-50/60">
                  <th className="sticky left-0 bg-zinc-50 px-4 py-2 text-left text-xs font-medium text-zinc-500">Field</th>
                  {sheets.map((s) => (
                    <th key={s.name} className="min-w-56 px-3 py-2 text-left text-xs font-medium text-zinc-500" hidden={!s.selected && sheets.some((x) => x.selected)}>
                      <div className="truncate text-zinc-900">{s.name}</div>
                      <label className="mt-1 flex items-center gap-1.5 font-normal">
                        Heading row
                        <Input
                          type="number"
                          min={1}
                          max={50}
                          value={s.firstRow + s.headerRow + 1}
                          onChange={(e) => {
                            const headerRow = Math.min(Math.max(0, Number(e.target.value) - s.firstRow - 1), s.rows.length - 1);
                            update(s.name, (cur) => ({ headerRow, mapping: mapSheet(cur, headerRow) }));
                          }}
                          className="h-7 w-16 px-2"
                        />
                      </label>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {fields.map((f) => (
                  <tr key={f.key}>
                    <td className="sticky left-0 whitespace-nowrap bg-white px-4 py-2 font-medium">
                      {f.label}
                      {f.required && <span className="text-red-500"> *</span>}
                    </td>
                    {sheets.map((s) => {
                      const headers = s.rows[s.headerRow] ?? [];
                      const width = Math.max(headers.length, ...s.rows.slice(s.headerRow, s.headerRow + 30).map((r) => r.length));
                      const sample = dataRows(s).slice(0, 10);
                      const options = [
                        { value: "-1", label: "— Not in this file —" },
                        ...Array.from({ length: width }, (_, i) => {
                          const example = sample.map((r) => r.cells[i]).find(Boolean);
                          return { value: String(i), label: `${headers[i]?.trim() || `Column ${colName(i)}`}${example ? `  ·  ${example.slice(0, 28)}` : ""}` };
                        }),
                      ];
                      return (
                        <td key={s.name} className="px-3 py-1.5" hidden={!s.selected && sheets.some((x) => x.selected)}>
                          <Select
                            aria-label={`${f.label} column in ${s.name}`}
                            value={String(s.mapping[f.key] ?? -1)}
                            onValueChange={(v) => update(s.name, (cur) => ({ mapping: { ...cur.mapping, [f.key]: Number(v) } }))}
                            options={options}
                            className={cn("h-8", f.required && (s.mapping[f.key] ?? -1) < 0 && "border-amber-400")}
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {sheets.length > 0 && (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>{options}</div>
          <Button size="lg" onClick={submit} disabled={busy || selected.length === 0}>
            {busy ? "Checking…" : `Preview import${selected.length ? ` (${pluralize(selected.length, "sheet")})` : ""}`}
          </Button>
        </div>
      )}
    </div>
  );
}
