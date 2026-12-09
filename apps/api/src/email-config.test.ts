import { describe, expect, it } from "vitest";
import { loadGmailConfig } from "./config.js";

const credentials = {
  GMAIL_CLIENT_ID: "client",
  GMAIL_CLIENT_SECRET: "secret",
  GMAIL_REFRESH_TOKEN: "token",
  GMAIL_SENDER_EMAIL: "sender@example.test",
};

describe("Gmail email configuration", () => {
  it("requires explicit selection and gives the development sink priority", () => {
    expect(loadGmailConfig(credentials)).toBeUndefined();
    expect(
      loadGmailConfig({ EMAIL_PROVIDER: "gmail", EMAIL_SINK_DIR: "/tmp/mail" }),
    ).toBeUndefined();
  });

  it("requires the sender and all OAuth credentials before enabling Gmail", () => {
    expect(() => loadGmailConfig({ EMAIL_PROVIDER: "gmail" })).toThrow("GMAIL_REFRESH_TOKEN");
    expect(() =>
      loadGmailConfig({
        EMAIL_PROVIDER: "gmail",
        ...credentials,
        GMAIL_SENDER_EMAIL: "sender@example.test,other@example.test",
      }),
    ).toThrow("a single mailbox address");
    expect(loadGmailConfig({ EMAIL_PROVIDER: "gmail", ...credentials })).toEqual({
      clientId: "client",
      clientSecret: "secret",
      refreshToken: "token",
      senderEmail: "sender@example.test",
    });
  });
});
