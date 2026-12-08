import { visitorOrigin } from "./visitor";

const NOT_FORWARDED = new Set([
  "connection",
  "content-length",
  "expect",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "x-lms-student-portal",
]);

const NOT_RETURNED = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "set-cookie",
  "transfer-encoding",
]);

const BODILESS = new Set([101, 204, 205, 304]);

export async function forwardToApi(
  request: Request,
  apiUrl: string,
  send: typeof fetch = fetch,
  basePath = "",
): Promise<Response> {
  const { pathname, search } = new URL(request.url);
  const apiPath =
    basePath && pathname.startsWith(`${basePath}/api/`)
      ? pathname.slice(basePath.length)
      : pathname;
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (!NOT_FORWARDED.has(key)) {
      headers.set(key, value);
    }
  });
  if (basePath) headers.set("x-lms-student-portal", "1");
  const read = request.method === "GET" || request.method === "HEAD";
  if (read && !headers.has("origin")) {
    headers.set("origin", visitorOrigin(request.headers));
  }

  let answer: Response;
  try {
    answer = await send(`${apiUrl}${apiPath}${search}`, {
      method: request.method,
      headers,
      redirect: "manual",
      signal: request.signal,
      ...(!read && { body: request.body, duplex: "half" }),
    } as RequestInit);
  } catch {
    return Response.json(
      { error: "bad_gateway", message: "The API did not answer" },
      { status: 502 },
    );
  }

  const returned = new Headers();
  answer.headers.forEach((value, key) => {
    if (!NOT_RETURNED.has(key)) {
      returned.set(key, value);
    }
  });
  for (const cookie of answer.headers.getSetCookie()) {
    returned.append("set-cookie", cookie);
  }
  return new Response(BODILESS.has(answer.status) ? null : answer.body, {
    status: answer.status,
    statusText: answer.statusText,
    headers: returned,
  });
}
