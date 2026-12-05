"use client";

import { Download, Eye, FileSpreadsheet, FileText, Images, MoreHorizontal, Pencil, Trash2, Upload } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { CompanySwitcher } from "@/components/company-switcher";
import { FilterSelect, SearchBox } from "@/components/filters";
import { PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { Confirm, Dialog, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Badge, Card, EmptyState, Notice } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { formatDate } from "@/lib/dates";
import { cn, pluralize } from "@/lib/utils";
import { type CategoryRef, type CompanyRef, sortCategories } from "../dealers/types";
import { deleteMedia, updateMedia, uploadMedia } from "./actions";

export type MediaItem = {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  size: number;
  companyId: string | null;
  categoryId: string | null;
  createdAt: Date;
  campaignCount: number;
};

const kindOf = (mime: string) => (mime.startsWith("image/") ? "Image" : mime === "application/pdf" ? "PDF" : "Excel");
const sizeText = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

export function MediaLibrary({ files, companies, categories, companyFilter, filtered }: { files: MediaItem[]; companies: CompanyRef[]; categories: CategoryRef[]; companyFilter: string; filtered: boolean }) {
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<MediaItem | null>(null);
  const [editing, setEditing] = useState<MediaItem | null>(null);
  const cats = sortCategories(categories);
  const company = (id: string | null) => companies.find((c) => c.id === id)?.shortName;
  const category = (id: string | null) => categories.find((c) => c.id === id)?.name;

  return (
    <>
      <PageHeader
        title="Media Library"
        description="Price lists, catalogues and product images to reuse in campaigns."
        actions={
          <Button onClick={() => setUploading(true)}>
            <Upload /> Upload files
          </Button>
        }
      />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchBox placeholder="Search files" />
        <CompanySwitcher compact value={companyFilter} companies={companies} />
        <FilterSelect param="category" label="All categories" options={cats.map((c) => ({ value: c.id, label: c.parentId ? `— ${c.name}` : c.name }))} />
        <FilterSelect param="type" label="All file types" options={[{ value: "image", label: "Images" }, { value: "pdf", label: "PDF" }, { value: "excel", label: "Excel / CSV" }]} />
      </div>
      {files.length === 0 ? (
        <Card>
          <EmptyState
            icon={Images}
            title={filtered ? "No files match these filters" : "No files yet"}
            description={filtered ? "Try clearing a filter." : "Upload price lists (PDF or Excel), catalogues and product images (JPG or PNG)."}
            action={!filtered && <Button onClick={() => setUploading(true)}>Upload files</Button>}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {files.map((f) => {
            const image = f.mimeType.startsWith("image/");
            return (
              <Card key={f.id} className="group overflow-hidden">
                <button type="button" onClick={() => (image ? setPreview(f) : window.open(`/api/media/${f.id}`, "_blank"))} className="block aspect-[4/3] w-full bg-zinc-50" aria-label={`Open ${f.title}`}>
                  {image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/media/${f.id}`} alt={f.title} loading="lazy" className="size-full object-cover" />
                  ) : (
                    <span className="flex size-full items-center justify-center">
                      {f.mimeType === "application/pdf" ? <FileText className="size-10 text-red-500/80" /> : <FileSpreadsheet className="size-10 text-emerald-600/80" />}
                    </span>
                  )}
                </button>
                <div className="flex items-start gap-1 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium" title={f.title}>
                      {f.title}
                    </p>
                    <p className="truncate text-xs text-zinc-500">
                      {kindOf(f.mimeType)} · {sizeText(f.size)} · {formatDate(f.createdAt)}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      <Badge>{company(f.companyId) ?? "All companies"}</Badge>
                      {f.categoryId && <Badge tone="blue">{category(f.categoryId)}</Badge>}
                      {image && f.size > 5 * 1024 * 1024 && <Badge tone="amber" title="WhatsApp API images must be 5 MB or less">Over 5 MB</Badge>}
                    </div>
                  </div>
                  <FileMenu file={f} onPreview={() => (image ? setPreview(f) : window.open(`/api/media/${f.id}`, "_blank"))} onEdit={() => setEditing(f)} />
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <UploadDialog open={uploading} onOpenChange={setUploading} companies={companies} categories={cats} defaultCompany={companyFilter} />
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-4xl">
          {preview && (
            <>
              <DialogHeader title={preview.title} description={`${sizeText(preview.size)} · ${preview.fileName}`} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/media/${preview.id}`} alt={preview.title} className="max-h-[70vh] w-full rounded-lg object-contain" />
              <DialogFooter>
                <Button variant="outline" asChild>
                  <a href={`/api/media/${preview.id}?download=1`}>
                    <Download /> Download
                  </a>
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      <EditDialog file={editing} onClose={() => setEditing(null)} companies={companies} categories={cats} />
    </>
  );
}

function FileMenu({ file, onPreview, onEdit }: { file: MediaItem; onPreview: () => void; onEdit: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [, start] = useTransition();
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${file.title}`}>
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem onSelect={onPreview}>
            <Eye /> Preview
          </MenuItem>
          <MenuItem asChild>
            <a href={`/api/media/${file.id}?download=1`}>
              <Download /> Download
            </a>
          </MenuItem>
          <MenuItem onSelect={onEdit}>
            <Pencil /> Edit details
          </MenuItem>
          <MenuItem destructive onSelect={() => setConfirming(true)}>
            <Trash2 /> Delete
          </MenuItem>
        </MenuContent>
      </Menu>
      <Confirm
        open={confirming}
        onOpenChange={setConfirming}
        title={`Delete ${file.title}?`}
        description={file.campaignCount ? `It is attached to ${pluralize(file.campaignCount, "campaign")}; they will no longer show it.` : "The file is removed from storage."}
        confirmLabel="Delete file"
        destructive
        onConfirm={() =>
          start(async () => {
            await deleteMedia(file.id);
            toast.success("File deleted");
          })
        }
      />
    </>
  );
}

function UploadDialog({ open, onOpenChange, companies, categories, defaultCompany }: { open: boolean; onOpenChange: (o: boolean) => void; companies: CompanyRef[]; categories: CategoryRef[]; defaultCompany: string }) {
  const [files, setFiles] = useState<File[]>([]);
  const [companyId, setCompanyId] = useState(defaultCompany);
  const [categoryId, setCategoryId] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const add = (list: FileList | null) => list && setFiles((f) => [...f, ...Array.from(list)].slice(0, 30));

  function upload() {
    const form = new FormData();
    for (const f of files) form.append("files", f);
    form.set("companyId", companyId);
    form.set("categoryId", categoryId);
    start(async () => {
      try {
        const res = await uploadMedia(form);
        setErrors(res.errors);
        if (res.uploaded) toast.success(`${pluralize(res.uploaded, "file")} uploaded`);
        if (!res.errors.length) {
          setFiles([]);
          onOpenChange(false);
        }
      } catch {
        toast.error("Upload failed. Files must be 16 MB or smaller.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title="Upload files" description="JPG, PNG, PDF, Excel or CSV, up to 16 MB each. WhatsApp API images must be 5 MB or less." />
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
            add(e.dataTransfer.files);
          }}
          className={cn("flex flex-col items-center gap-1.5 rounded-lg border border-dashed px-4 py-8 text-sm", dragging ? "border-zinc-500 bg-zinc-50" : "border-zinc-300 hover:bg-zinc-50")}
        >
          <Upload className="size-5 text-zinc-500" />
          {files.length ? pluralize(files.length, "file") + " chosen. Click to add more." : "Drop files here or click to choose"}
        </button>
        <input ref={input} type="file" multiple accept=".jpg,.jpeg,.png,.pdf,.xlsx,.xls,.csv" className="hidden" onChange={(e) => add(e.target.files)} />
        {files.length > 0 && (
          <ul className="max-h-32 overflow-y-auto text-xs text-zinc-600">
            {files.map((f, i) => (
              <li key={i} className="truncate">
                {f.name}
              </li>
            ))}
          </ul>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Company">
            <Select value={companyId} onValueChange={setCompanyId} options={[{ value: "", label: "All companies" }, ...companies.map((c) => ({ value: c.id, label: c.name }))]} />
          </Field>
          <Field label="Product category">
            <Select value={categoryId} onValueChange={setCategoryId} options={[{ value: "", label: "No category" }, ...categories.map((c) => ({ value: c.id, label: c.parentId ? `— ${c.name}` : c.name }))]} />
          </Field>
        </div>
        {errors.length > 0 && (
          <Notice tone="red">
            {errors.map((e) => (
              <div key={e}>{e}</div>
            ))}
          </Notice>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={upload} disabled={!files.length || busy}>
            {busy ? "Uploading…" : "Upload"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ file, onClose, companies, categories }: { file: MediaItem | null; onClose: () => void; companies: CompanyRef[]; categories: CategoryRef[] }) {
  return (
    <Dialog open={!!file} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>{file && <EditForm key={file.id} file={file} onClose={onClose} companies={companies} categories={categories} />}</DialogContent>
    </Dialog>
  );
}

function EditForm({ file, onClose, companies, categories }: { file: MediaItem; onClose: () => void; companies: CompanyRef[]; categories: CategoryRef[] }) {
  const [title, setTitle] = useState(file.title);
  const [companyId, setCompanyId] = useState(file.companyId ?? "");
  const [categoryId, setCategoryId] = useState(file.categoryId ?? "");
  const [busy, start] = useTransition();
  return (
    <>
      <DialogHeader title="Edit file details" description={file.fileName} />
      <Field label="Title">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Company">
          <Select value={companyId} onValueChange={setCompanyId} options={[{ value: "", label: "All companies" }, ...companies.map((c) => ({ value: c.id, label: c.name }))]} />
        </Field>
        <Field label="Product category">
          <Select value={categoryId} onValueChange={setCategoryId} options={[{ value: "", label: "No category" }, ...categories.map((c) => ({ value: c.id, label: c.parentId ? `— ${c.name}` : c.name }))]} />
        </Field>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={!title.trim() || busy}
          onClick={() =>
            start(async () => {
              await updateMedia({ id: file.id, title, companyId: companyId || null, categoryId: categoryId || null });
              toast.success("Saved");
              onClose();
            })
          }
        >
          Save
        </Button>
      </DialogFooter>
    </>
  );
}
