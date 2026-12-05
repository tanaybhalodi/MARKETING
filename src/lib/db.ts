import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const g = globalThis as unknown as { db?: PrismaClient };

export const db = g.db ?? new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

// Dev hot-reload re-imports modules; reuse one client instead of opening a new pool each time.
if (process.env.NODE_ENV !== "production") g.db = db;
