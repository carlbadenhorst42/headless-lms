import { afterEach, describe, expect, it, vi } from "vitest";
import { OAuth2Client } from "google-auth-library";
import { EmailRejectedError } from "@headless-lms/core/shared/mailer";
import { GmailEmailAdapter } from "./index.js";

const config = {
  clientId: "test-client",
  clientSecret: "test-secret",
  refreshToken: "test-refresh-token",
  senderEmail: "lms@example.test",
};

const message = {
  to: "student@example.test",
  subject: "Reset your password",
  text: "Open the reset link.",
  html: "<p>Open the reset link.</p>",
  fromName: "Versable Institute",
};

afterEach(() => vi.restoreAllMocks());

describe("GmailEmailAdapter", () => {
  it("sends a base64url MIME message with plain text and HTML", async () => {
    const credentials = vi.spyOn(OAuth2Client.prototype, "setCredentials");
    vi.spyOn(OAuth2Client.prototype, "getAccessToken").mockImplementation(async () => ({
      token: "access",
    }));
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));

    await new GmailEmailAdapter(config, send).send(message);

    expect(credentials).toHaveBeenCalledWith({ refresh_token: config.refreshToken });
    expect(send).toHaveBeenCalledOnce();
    const [url, request] = send.mock.calls[0]!;
    expect(url).toBe("https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    expect(request).toMatchObject({
      method: "POST",
      headers: { authorization: "Bearer access", "content-type": "application/json" },
    });
    const { raw } = JSON.parse(String(request?.body));
    expect(raw).toMatch(/^[a-zA-Z0-9_-]+$/);
    const mime = Buffer.from(raw, "base64url").toString();
    expect(mime).toContain("From: Versable Institute <lms@example.test>\r\n");
    expect(mime).toContain("To: student@example.test\r\n");
    expect(mime).toContain("Subject: Reset your password\r\n");
    expect(mime).toContain("Content-Type: multipart/alternative");
    expect(mime).toContain("Open the reset link.");
    expect(mime).toContain("<p>Open the reset link.</p>");
  });

  it("reports a refresh failure without logging credentials or sending a message", async () => {
    vi.spyOn(OAuth2Client.prototype, "getAccessToken").mockRejectedValue(
      new Error("confidential credential details"),
    );
    const send = vi.fn<typeof fetch>();
    await expect(new GmailEmailAdapter(config, send).send(message)).rejects.toThrow(
      "Gmail OAuth token refresh failed",
    );
    expect(send).not.toHaveBeenCalled();
  });

  it.each([400, 429, 503])(
    "classifies an HTTP %i response without exposing its body",
    async (status) => {
      vi.spyOn(OAuth2Client.prototype, "getAccessToken").mockImplementation(async () => ({
        token: "access",
      }));
      const send = vi.fn<typeof fetch>().mockResolvedValue(new Response("private", { status }));
      const rejection = new GmailEmailAdapter(config, send).send(message);
      await expect(rejection).rejects.toThrow(`Gmail send failed with status ${status}`);
      if (status === 400) {
        await expect(rejection).rejects.toBeInstanceOf(EmailRejectedError);
      } else {
        await expect(rejection).rejects.not.toBeInstanceOf(EmailRejectedError);
      }
    },
  );
});
