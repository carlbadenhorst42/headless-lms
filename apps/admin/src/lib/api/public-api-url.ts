export const API_SAME_ORIGIN = process.env.NEXT_PUBLIC_API_SAME_ORIGIN === "true";

export const PUBLIC_API_URL = API_SAME_ORIGIN
  ? ""
  : (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000");
