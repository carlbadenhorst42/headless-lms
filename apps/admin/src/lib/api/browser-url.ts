import { basePath } from "@/lib/base-path";

export const browserApiUrl = basePath
  ? ""
  : (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000");
