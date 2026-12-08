import { headers } from "next/headers";

import { browserApiUrl } from "@/lib/api/browser-url";
import { serverApi } from "@/lib/api/server";
import { requireAuth } from "@/lib/auth/server-session";

import { ConnectedAppsView } from "./connected-apps-view";

export default async function ConnectedAppsPage() {
  const dataPromise = serverApi.listConnectedApps();
  await requireAuth(dataPromise);
  const [apps, request] = await Promise.all([dataPromise, headers()]);
  const host = request.get("x-forwarded-host") ?? request.get("host") ?? "localhost";
  const protocol = request.get("x-forwarded-proto") ?? "https";
  const mcpUrl = `${browserApiUrl || `${protocol}://${host}`}/mcp`;
  return <ConnectedAppsView apps={apps} mcpUrl={mcpUrl} />;
}
