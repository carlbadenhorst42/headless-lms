export const basePath = process.env.NEXT_PUBLIC_LMS_SERVICES === "1" ? "/admin" : "";

export function appPath(path: string): string {
  return `${basePath}${path}`;
}
