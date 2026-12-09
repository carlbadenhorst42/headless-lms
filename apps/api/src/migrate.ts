import { runMigrations } from "@headless-lms/server";

await runMigrations(process.env.DATABASE_URL ?? "");
console.log("Migrations applied.");
