"use server";

import path from "node:path";
import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { contentMatches, deleteFile, MEDIA_TYPES, newKey, putFile } from "@/lib/storage";

const MAX_BYTES = 16 * 1024 * 1024;

/** Upload one or more files into the library, tagged with an optional company and category. */
export async function uploadMedia(form: FormData) {
  await requireUser();
  const companyId = String(form.get("companyId") ?? "") || null;
  const categoryId = String(form.get("categoryId") ?? "") || null;
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const errors: string[] = [];
  let uploaded = 0;
  for (const file of files.slice(0, 30)) {
    const type = MEDIA_TYPES[path.extname(file.name).toLowerCase()];
    if (!type) {
      errors.push(`${file.name}: only JPG, PNG, PDF, Excel and CSV files are allowed.`);
      continue;
    }
    if (file.size > MAX_BYTES) {
      errors.push(`${file.name}: larger than 16 MB.`);
      continue;
    }
    const data = new Uint8Array(await file.arrayBuffer());
    if (!contentMatches(type, data)) {
      errors.push(`${file.name}: the file content does not match its extension.`);
      continue;
    }
    const storageKey = newKey(file.name);
    await putFile(storageKey, data, type);
    const title = file.name.replace(/\.[^.]+$/, "").slice(0, 120);
    await db.mediaFile.create({ data: { title, fileName: file.name.slice(0, 200), mimeType: type, size: file.size, storageKey, companyId, categoryId } });
    uploaded++;
  }
  refresh();
  return { uploaded, errors };
}

export async function updateMedia(input: { id: string; title: string; companyId: string | null; categoryId: string | null }) {
  await requireUser();
  const d = z.object({ id: z.string(), title: z.string().trim().min(1).max(120), companyId: z.string().nullable(), categoryId: z.string().nullable() }).parse(input);
  await db.mediaFile.update({ where: { id: d.id }, data: { title: d.title, companyId: d.companyId || null, categoryId: d.categoryId || null } });
  refresh();
}

export async function deleteMedia(id: string) {
  await requireUser();
  const file = await db.mediaFile.delete({ where: { id } });
  await deleteFile(file.storageKey);
  refresh();
}
