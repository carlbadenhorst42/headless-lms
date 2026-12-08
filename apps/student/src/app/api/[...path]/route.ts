import { forwardToApi } from "@/lib/api/forward";
import { apiBaseUrl } from "@/lib/api/api-url";

import { basePath } from "@/lib/base-path";

export const dynamic = "force-dynamic";

const forward = (request: Request) => forwardToApi(request, apiBaseUrl(), fetch, basePath);

export {
  forward as GET,
  forward as HEAD,
  forward as POST,
  forward as PUT,
  forward as PATCH,
  forward as DELETE,
  forward as OPTIONS,
};
