"use client";

import { Copy, KeyRound, RefreshCw, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Field, Input, Label, Textarea } from "@/components/ui/input";
import { Badge, Card, CardHeader, Notice } from "@/components/ui/misc";
import { Select } from "@/components/ui/select";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/dates";
import { billsText, REMINDER_PLACEHOLDERS, renderMessage } from "@/lib/messages";
import { formatAmount } from "@/lib/money";
import { extractMobiles, formatMobile } from "@/lib/phone";
import {
  changeOwnPassword, createUser, forgetSheet, resetPassword, saveCompany, saveImportDefaults, saveWhatsApp, syncTemplates, testWhatsApp, updateUser, uploadLogo,
} from "./actions";

type Company = { id: string; name: string; shortName: string; signature: string; reminderTemplate: string; hasLogo: boolean; logoVersion: string };
type WhatsApp = {
  phoneNumberId: string;
  wabaId: string;
  verifyToken: string;
  perSecond: number;
  dailyLimit: number;
  accessTokenSource: "env" | "app" | "none";
  appSecretSource: "env" | "app" | "none";
  envLocked: { phoneNumberId: boolean; wabaId: boolean; verifyToken: boolean };
  canSaveSecrets: boolean;
  webhookUrl: string;
  ready: boolean;
};
type Template = { id: string; name: string; language: string; category: string; status: string; vars: number; header: string; unsupported: string | null; syncedAt: Date };
type User = { id: string; name: string; email: string; role: "ADMIN" | "STAFF"; active: boolean; createdAt: Date };
type Imports = { dealerMode: "fill" | "overwrite" | "skip"; outstandingMode: "full" | "partial"; sheets: { key: string; mapping: Record<string, string>; companyId: string | null }[] };

/** Runs a server action that returns { error? } and shows the outcome. */
function useAction() {
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string } | void>, success?: string) =>
    start(async () => {
      try {
        const res = await fn();
        if (res && "error" in res && res.error) toast.error(res.error);
        else if (success) toast.success(success);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Something went wrong.");
      }
    });
  return { busy, run };
}

export function SettingsTabs({ tab, me, companies, whatsapp, templates, users, imports }: { tab: string; me: string; companies: Company[]; whatsapp: WhatsApp; templates: Template[]; users: User[]; imports: Imports }) {
  const router = useRouter();
  return (
    <Tabs value={tab} onValueChange={(t) => router.replace(`/settings?tab=${t}`, { scroll: false })}>
      <div className="mb-5 overflow-x-auto">
        <TabsList>
          <TabsTrigger value="companies">Companies</TabsTrigger>
          <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="import">Import</TabsTrigger>
          <TabsTrigger value="account">Your account</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="companies" className="grid gap-5">
        {companies.map((c) => (
          <CompanyForm key={c.id} company={c} />
        ))}
      </TabsContent>
      <TabsContent value="whatsapp" className="grid gap-5">
        <WhatsAppForm wa={whatsapp} />
        <TemplatesCard templates={templates} canSync={!!whatsapp.wabaId && whatsapp.accessTokenSource !== "none"} />
      </TabsContent>
      <TabsContent value="users">
        <UsersCard users={users} me={me} />
      </TabsContent>
      <TabsContent value="import" className="grid gap-5">
        <ImportCard imports={imports} companies={companies} />
      </TabsContent>
      <TabsContent value="account">
        <AccountSettings />
      </TabsContent>
    </Tabs>
  );
}

const SAMPLE_BILLS = [
  { billNo: "374", billDate: new Date(Date.UTC(2026, 6, 28)), dueDate: null, amount: 17516 },
  { billNo: "1019", billDate: new Date(Date.UTC(2026, 10, 26)), dueDate: null, amount: 28201 },
];

function CompanyForm({ company }: { company: Company }) {
  const [form, setForm] = useState(company);
  const { busy, run } = useAction();
  const logo = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Company>) => setForm((f) => ({ ...f, ...patch }));
  const preview = renderMessage(form.reminderTemplate, {
    dealer_name: "SHUBHAM ENTERPRISE (VIRAMGAM)",
    company_name: form.name,
    amount: formatAmount(45717),
    bills: billsText(SAMPLE_BILLS),
    signature: form.signature,
  });
  return (
    <Card>
      <CardHeader title={company.name} description="Name, logo and how reminders from this company read." />
      <div className="grid gap-5 p-4 lg:grid-cols-2">
        <div className="grid content-start gap-4">
          <div className="flex items-center gap-3">
            <div className="flex size-14 items-center justify-center overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 text-xs text-zinc-400">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {company.hasLogo ? <img src={`/api/logo/${company.id}?v=${encodeURIComponent(company.logoVersion)}`} alt="" className="size-full object-contain" /> : "Logo"}
            </div>
            <Button variant="outline" size="sm" onClick={() => logo.current?.click()} disabled={busy}>
              {company.hasLogo ? "Change logo" : "Upload logo"}
            </Button>
            <input
              ref={logo}
              type="file"
              accept=".png,.jpg,.jpeg"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const data = new FormData();
                data.set("companyId", company.id);
                data.set("file", file);
                run(() => uploadLogo(data), "Logo updated");
                e.target.value = "";
              }}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <Field label="Company name">
              <Input value={form.name} onChange={(e) => set({ name: e.target.value })} />
            </Field>
            <Field label="Short name">
              <Input value={form.shortName} onChange={(e) => set({ shortName: e.target.value })} />
            </Field>
          </div>
          <Field label="WhatsApp signature" hint="Fills {signature} at the end of reminders.">
            <Textarea value={form.signature} onChange={(e) => set({ signature: e.target.value })} rows={3} />
          </Field>
          <Field label="Default payment reminder message" hint={`Placeholders: ${REMINDER_PLACEHOLDERS.join(" ")}. {bills} lists each bill, marking ones older than 30 days as overdue.`}>
            <Textarea value={form.reminderTemplate} onChange={(e) => set({ reminderTemplate: e.target.value })} rows={14} className="font-mono text-xs" />
          </Field>
          <div>
            <Button onClick={() => run(() => saveCompany(form), "Company saved")} disabled={busy}>
              Save company
            </Button>
          </div>
        </div>
        <div className="grid content-start gap-1.5">
          <Label>Preview with sample bills</Label>
          <pre className="whitespace-pre-wrap rounded-lg border border-zinc-200 bg-[#efeae2] p-3 font-sans text-[13px] leading-relaxed text-zinc-800">
            <span className="block rounded-lg bg-white p-3 shadow-xs">{preview}</span>
          </pre>
        </div>
      </div>
    </Card>
  );
}

const SOURCE: Record<string, string> = { env: "Set in the server environment", app: "Saved here (encrypted)", none: "Not set" };

function WhatsAppForm({ wa }: { wa: WhatsApp }) {
  const [form, setForm] = useState({ phoneNumberId: wa.phoneNumberId, wabaId: wa.wabaId, verifyToken: wa.verifyToken, perSecond: wa.perSecond, dailyLimit: wa.dailyLimit, accessToken: "", appSecret: "" });
  const [test, setTest] = useState<string | null>(null);
  const { busy, run } = useAction();
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const secretInput = (key: "accessToken" | "appSecret", source: string, label: string) => (
    <Field label={label} hint={SOURCE[source]}>
      <Input
        type="password"
        autoComplete="off"
        value={form[key]}
        disabled={source === "env"}
        onChange={(e) => set({ [key]: e.target.value })}
        placeholder={source === "env" ? "Set in the server environment" : source === "app" ? "Saved. Leave blank to keep it" : "Paste it here"}
      />
    </Field>
  );
  return (
    <Card>
      <CardHeader
        title="WhatsApp Business Cloud API"
        description="From your Meta app: WhatsApp → API Setup. Manual WhatsApp sending works without any of this."
        action={wa.ready ? <Badge tone="green">Connected</Badge> : <Badge>Not set up</Badge>}
      />
      <div className="grid gap-4 p-4 sm:grid-cols-2">
        <Field label="Phone number ID" hint={wa.envLocked.phoneNumberId ? "Set in the server environment" : undefined}>
          <Input value={form.phoneNumberId} disabled={wa.envLocked.phoneNumberId} onChange={(e) => set({ phoneNumberId: e.target.value })} />
        </Field>
        <Field label="WhatsApp Business Account ID" hint={wa.envLocked.wabaId ? "Set in the server environment" : "Needed to sync templates"}>
          <Input value={form.wabaId} disabled={wa.envLocked.wabaId} onChange={(e) => set({ wabaId: e.target.value })} />
        </Field>
        {secretInput("accessToken", wa.accessTokenSource, "Access token (permanent system-user token)")}
        {secretInput("appSecret", wa.appSecretSource, "App secret (checks that webhooks come from Meta)")}
        {!wa.canSaveSecrets && (
          <Notice tone="amber" className="sm:col-span-2">
            To save the token or app secret here, set SECRET_KEY on the server first. You can also set WHATSAPP_ACCESS_TOKEN and WHATSAPP_APP_SECRET as environment variables.
          </Notice>
        )}
        <Field label="Webhook callback URL" hint="Paste into Meta: WhatsApp → Configuration → Webhook, then subscribe to the messages field.">
          <div className="flex gap-2">
            <Input value={wa.webhookUrl} readOnly className="font-mono text-xs" />
            <Button variant="outline" size="icon" onClick={() => navigator.clipboard.writeText(wa.webhookUrl).then(() => toast.success("Copied"))} aria-label="Copy callback URL">
              <Copy />
            </Button>
          </div>
        </Field>
        <Field label="Webhook verify token" hint="Any secret phrase; type the same one in Meta.">
          <div className="flex gap-2">
            <Input value={form.verifyToken} disabled={wa.envLocked.verifyToken} onChange={(e) => set({ verifyToken: e.target.value })} />
            <Button variant="outline" disabled={wa.envLocked.verifyToken} onClick={() => set({ verifyToken: crypto.randomUUID().replace(/-/g, "") })}>
              Generate
            </Button>
          </div>
        </Field>
        <Field label="Messages per second" hint="Meta allows 80 per second; a lower number is gentler.">
          <Input type="number" min={1} max={80} value={form.perSecond} onChange={(e) => set({ perSecond: Number(e.target.value) })} />
        </Field>
        <Field label="Daily sending limit" hint="Your messaging tier from WhatsApp Manager (new numbers start at 250 a day).">
          <Input type="number" min={1} value={form.dailyLimit} onChange={(e) => set({ dailyLimit: Number(e.target.value) })} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 p-4">
        <Button onClick={() => run(() => saveWhatsApp(form), "WhatsApp settings saved")} disabled={busy}>
          Save
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const res = await testWhatsApp();
              if ("error" in res) return res;
              setTest(`Connected to ${res.name || "your business"} (${res.phone}), quality ${res.quality || "unknown"}.`);
            })
          }
        >
          Test connection
        </Button>
        {test && <span className="text-sm text-emerald-700">{test}</span>}
      </div>
    </Card>
  );
}

function TemplatesCard({ templates, canSync }: { templates: Template[]; canSync: boolean }) {
  const { busy, run } = useAction();
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Message templates"
        description="Create and get templates approved in WhatsApp Manager, then sync them here. Only approved ones can be sent."
        action={
          <Button
            variant="outline"
            size="sm"
            disabled={busy || !canSync}
            onClick={() =>
              run(async () => {
                const res = await syncTemplates();
                if ("error" in res) return res;
                toast.success(`${res.count} templates synced, ${res.approved} approved`);
              })
            }
          >
            <RefreshCw /> Sync templates
          </Button>
        }
      />
      {templates.length === 0 ? (
        <p className="p-4 text-sm text-zinc-500">No templates synced yet. A useful first one is a UTILITY template such as: “Dear {"{{1}}"}, your outstanding with {"{{2}}"} is ₹{"{{3}}"}. Bills: {"{{4}}"}. Kindly arrange the payment.”</p>
      ) : (
        <Table>
          <THead>
            <tr>
              <TH>Template</TH>
              <TH>Category</TH>
              <TH>Variables</TH>
              <TH>Header</TH>
              <TH>Status</TH>
            </tr>
          </THead>
          <TBody>
            {templates.map((t) => (
              <TR key={t.id}>
                <TD>
                  <span className="font-medium">{t.name}</span> <span className="text-xs text-zinc-500">{t.language}</span>
                  {t.unsupported && <div className="text-xs text-amber-700">{t.unsupported}</div>}
                </TD>
                <TD className="text-zinc-600">{t.category.toLowerCase()}</TD>
                <TD className="tabular">{t.vars}</TD>
                <TD className="text-zinc-600">{t.header === "NONE" ? "—" : t.header.toLowerCase()}</TD>
                <TD>
                  <Badge tone={t.status === "APPROVED" ? "green" : t.status === "REJECTED" || t.status === "DELETED" ? "red" : "amber"}>{t.status.toLowerCase()}</Badge>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      )}
    </Card>
  );
}

function UsersCard({ users, me }: { users: User[]; me: string }) {
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<User | null>(null);
  const { busy, run } = useAction();
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Users"
        description="Admins can change settings and users; staff do the daily work."
        action={
          <Button size="sm" onClick={() => setAdding(true)}>
            <UserPlus /> Add user
          </Button>
        }
      />
      <Table>
        <THead>
          <tr>
            <TH>Name</TH>
            <TH>Role</TH>
            <TH>Status</TH>
            <TH className="hidden md:table-cell">Added</TH>
            <TH className="text-right">Actions</TH>
          </tr>
        </THead>
        <TBody>
          {users.map((u) => (
            <TR key={u.id}>
              <TD>
                <div className="font-medium">
                  {u.name} {u.id === me && <span className="text-xs font-normal text-zinc-500">(you)</span>}
                </div>
                <div className="text-xs text-zinc-500">{u.email}</div>
              </TD>
              <TD>
                <Select
                  aria-label={`Role of ${u.name}`}
                  value={u.role}
                  onValueChange={(role) => run(() => updateUser({ id: u.id, role: role as User["role"] }), "Role updated")}
                  options={[{ value: "ADMIN", label: "Admin" }, { value: "STAFF", label: "Staff" }]}
                  className="h-8 w-28"
                />
              </TD>
              <TD>{u.active ? <Badge tone="green">Active</Badge> : <Badge>Disabled</Badge>}</TD>
              <TD className="hidden text-zinc-500 md:table-cell">{formatDate(u.createdAt)}</TD>
              <TD>
                <div className="flex justify-end gap-1.5">
                  <Button variant="outline" size="xs" onClick={() => setResetting(u)}>
                    <KeyRound /> Reset password
                  </Button>
                  <Button variant="ghost" size="xs" disabled={busy} onClick={() => run(() => updateUser({ id: u.id, active: !u.active }), u.active ? "User disabled" : "User enabled")}>
                    {u.active ? "Disable" : "Enable"}
                  </Button>
                </div>
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <AddUserDialog open={adding} onOpenChange={setAdding} />
      <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />
    </Card>
  );
}

function AddUserDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "STAFF" as User["role"] });
  const [busy, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title="Add user" description="They sign in with this email and password." />
        <Field label="Name">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="Email">
          <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label="Role">
          <Select value={form.role} onValueChange={(role) => setForm({ ...form, role: role as User["role"] })} options={[{ value: "STAFF", label: "Staff" }, { value: "ADMIN", label: "Admin" }]} />
        </Field>
        <DialogFooter>
          <Button
            disabled={busy}
            onClick={() =>
              start(async () => {
                const res = await createUser(form);
                if (res.error) return void toast.error(res.error);
                toast.success("User added");
                setForm({ name: "", email: "", password: "", role: "STAFF" });
                onOpenChange(false);
              })
            }
          >
            Add user
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, start] = useTransition();
  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader title={`New password for ${user?.name}`} description="They are signed out everywhere and use the new password next time." />
        <Field label="New password" hint="At least 8 characters.">
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </Field>
        <DialogFooter>
          <Button
            disabled={busy}
            onClick={() =>
              start(async () => {
                const res = await resetPassword({ id: user!.id, password });
                if (res.error) return void toast.error(res.error);
                toast.success("Password changed");
                setPassword("");
                onClose();
              })
            }
          >
            Set password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const FIELD_NAMES: Record<string, string> = {
  name: "Name", party: "Party", mobile: "Mobile", altMobile: "Alt mobile", amount: "Amount", billNo: "Bill no", billDate: "Bill date", dueDate: "Due date",
  city: "City", area: "Area", state: "State", dealerType: "Dealer type", customerType: "Customer type", companies: "Companies", categories: "Categories", optIn: "Opt-in",
};

function ImportCard({ imports, companies }: { imports: Imports; companies: Company[] }) {
  const [modes, setModes] = useState({ dealerMode: imports.dealerMode, outstandingMode: imports.outstandingMode });
  const [sample, setSample] = useState("+91 98250-12345 / 094270 12345");
  const { busy, run } = useAction();
  const mobiles = extractMobiles(sample);
  return (
    <>
      <Card>
        <CardHeader title="Import defaults" description="Pre-selected in the import screens; you can still change them per import." />
        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <Field label="Dealer import: when a mobile number already exists">
            <Select
              value={modes.dealerMode}
              onValueChange={(v) => setModes({ ...modes, dealerMode: v as Imports["dealerMode"] })}
              options={[
                { value: "fill", label: "Only fill empty fields" },
                { value: "overwrite", label: "Replace with the file's values" },
                { value: "skip", label: "Leave existing dealers unchanged" },
              ]}
            />
          </Field>
          <Field label="Outstanding import: dealers missing from the sheet">
            <Select
              value={modes.outstandingMode}
              onValueChange={(v) => setModes({ ...modes, outstandingMode: v as Imports["outstandingMode"] })}
              options={[
                { value: "full", label: "Set their balance to ₹0" },
                { value: "partial", label: "Leave their balance as it is" },
              ]}
            />
          </Field>
        </div>
        <div className="border-t border-zinc-100 p-4">
          <Button onClick={() => run(() => saveImportDefaults(modes), "Import defaults saved")} disabled={busy}>
            Save defaults
          </Button>
        </div>
      </Card>

      <Card>
        <CardHeader title="Mobile number formatting" description="How imports read numbers: +91, 91 and a leading 0 are removed, spaces and dashes ignored, and only 10-digit mobiles starting with 6–9 are kept. A second number in the same cell becomes the alternate mobile; landlines are rejected." />
        <div className="grid gap-2 p-4 sm:grid-cols-2 sm:items-end">
          <Field label="Try a value">
            <Input value={sample} onChange={(e) => setSample(e.target.value)} />
          </Field>
          <p className="pb-2 text-sm">
            {mobiles.length ? (
              <>
                Mobile <b className="tabular">{formatMobile(mobiles[0])}</b>
                {mobiles[1] && (
                  <>
                    , alternate <b className="tabular">{formatMobile(mobiles[1])}</b>
                  </>
                )}
              </>
            ) : (
              <span className="text-red-700">Not a valid Indian mobile number</span>
            )}
          </p>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Remembered sheets" description="Column choices saved from earlier imports, matched by sheet name. Forget one to choose its columns again." />
        {imports.sheets.length === 0 ? (
          <p className="p-4 text-sm text-zinc-500">Nothing remembered yet.</p>
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Sheet</TH>
                <TH>Columns</TH>
                <TH className="w-24" />
              </tr>
            </THead>
            <TBody>
              {imports.sheets.map((s) => {
                const [kind, name] = [s.key.split(":")[0], s.key.slice(s.key.indexOf(":") + 1)];
                return (
                  <TR key={s.key}>
                    <TD>
                      <div className="font-medium">{name}</div>
                      <div className="text-xs text-zinc-500">
                        {kind === "dealers" ? "Dealer import" : `Outstanding · ${companies.find((c) => c.id === s.companyId)?.name ?? "no company"}`}
                      </div>
                    </TD>
                    <TD className="text-xs text-zinc-600">
                      {Object.entries(s.mapping)
                        .map(([f, h]) => `${FIELD_NAMES[f] ?? f} ← ${h}`)
                        .join(" · ")}
                    </TD>
                    <TD>
                      <Button variant="ghost" size="xs" onClick={() => run(() => forgetSheet(s.key), "Forgotten")}>
                        Forget
                      </Button>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}

export function AccountSettings() {
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [busy, start] = useTransition();
  return (
    <Card className="max-w-lg">
      <CardHeader title="Change your password" />
      <div className="grid gap-4 p-4">
        <Field label="Current password">
          <Input type="password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} autoComplete="current-password" />
        </Field>
        <Field label="New password" hint="At least 8 characters.">
          <Input type="password" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} autoComplete="new-password" />
        </Field>
        <Field label="Repeat new password" error={form.confirm && form.confirm !== form.next ? "The passwords don't match." : undefined}>
          <Input type="password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" />
        </Field>
        <div>
          <Button
            disabled={busy || !form.next || form.next !== form.confirm}
            onClick={() =>
              start(async () => {
                const res = await changeOwnPassword({ current: form.current, next: form.next });
                if (res.error) return void toast.error(res.error);
                toast.success("Password changed");
                setForm({ current: "", next: "", confirm: "" });
              })
            }
          >
            Change password
          </Button>
        </div>
      </div>
    </Card>
  );
}

