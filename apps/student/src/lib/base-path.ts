export const basePath = process.env.NEXT_PUBLIC_LMS_SERVICES === "1" ? "/student" : "";

export function appPath(path: string): string {
  return `${basePath}${path}`;
}
