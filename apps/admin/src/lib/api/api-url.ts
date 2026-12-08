import "server-only";

import { basePath } from "../base-path";

export function apiBaseUrl(): string {
  const boundUrl = process.env.LMS_API_INTERNAL_URL;
  if (basePath && !boundUrl) {
    throw new Error("Vercel service binding LMS_API_INTERNAL_URL is unavailable");
  }
  const url =
    boundUrl ?? process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
  return url.replace(/\/+$/, "");
}
