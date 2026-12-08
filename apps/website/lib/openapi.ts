import { createOpenAPI, type OpenAPIServer } from "fumadocs-openapi/server";

import spec from "../../../packages/sdk/openapi.json";

const specPath = "../../packages/sdk/openapi.json";

// Server-side only. The spec is generated from the routes by `pnpm gen:sdk`.
// The recursive JsonValue schemas are flattened to `{}` (arbitrary JSON) —
// fumadocs-openapi's schema rendering blows the heap on self-referencing refs.
export const openapi = createOpenAPI({
  input: {
    [specPath]: async () => {
      const document = structuredClone(spec);
      const schemas: Record<string, unknown> = document.components?.schemas ?? {};
      for (const name of ["JsonValue", "JsonValueInput"]) {
        if (name in schemas) {
          schemas[name] = {};
        }
      }
      return document as unknown as Awaited<ReturnType<OpenAPIServer["getSchema"]>>["bundled"];
    },
  },
});
