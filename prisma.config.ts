import { defineConfig } from "prisma/config";

// The Prisma CLI does not read .env by itself; Next.js does, so only load it here.
try {
  process.loadEnvFile();
} catch {}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  // Optional so `npm install` (prisma generate) works before a database exists; migrate needs it set.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
