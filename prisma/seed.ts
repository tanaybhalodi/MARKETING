import { randomBytes } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { DEFAULT_REMINDER_TEMPLATE } from "../src/lib/messages";
import { hashPassword } from "../src/lib/password";

try {
  process.loadEnvFile();
} catch {}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

// Signatures copied from the reminders the ledger sheet sends today.
const COMPANIES = [
  { name: "Ahmedabad Home Appliances", shortName: "AHA", signature: "Regards,\nAhmedabad Home Appliances.", sortOrder: 1 },
  { name: "Ahmedabad Home Appliances (Clock Division)", shortName: "AHA Clock", signature: "Regards,\nAhmedabad Home Appliances.", sortOrder: 2 },
  { name: "VK Associates", shortName: "VK", signature: "Regards,\nVK ASSOCIATES\n(Oreva)", sortOrder: 3 },
];

const CATEGORIES: [name: string, parent: string | null][] = [
  ["Clock", null],
  ["Electric", null],
  ["Power Strip", "Electric"],
  ["Home Appliances", null],
  ["LED Lighting", null],
];

async function main() {
  // Runs on every start (free hosts have no terminal), so it only fills empty tables:
  // a company renamed in Settings must not come back as a second company.
  if ((await db.company.count()) === 0) {
    for (const c of COMPANIES) await db.company.create({ data: { ...c, reminderTemplate: DEFAULT_REMINDER_TEMPLATE } });
  }
  if ((await db.productCategory.count()) === 0) {
    for (const [i, [name, parent]] of CATEGORIES.entries()) {
      const parentId = parent ? (await db.productCategory.findUniqueOrThrow({ where: { name: parent } })).id : null;
      await db.productCategory.create({ data: { name, parentId, sortOrder: i } });
    }
  }
  if ((await db.user.count()) === 0) {
    const email = (process.env.ADMIN_EMAIL || "admin@example.com").toLowerCase();
    const password = process.env.ADMIN_PASSWORD || randomBytes(9).toString("base64url");
    await db.user.create({ data: { name: "Admin", email, passwordHash: await hashPassword(password), role: "ADMIN" } });
    console.log(`Admin user: ${email}${process.env.ADMIN_PASSWORD ? "" : `  password: ${password}  (change it in Settings → Users)`}`);
  }
  console.log("Seed complete.");
}

main().finally(() => db.$disconnect());
