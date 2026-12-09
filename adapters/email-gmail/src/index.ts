import { OAuth2Client } from "google-auth-library";
import nodemailer from "nodemailer";
import type { EmailMessage, EmailSender } from "@headless-lms/core/types";
import { EmailRejectedError } from "@headless-lms/core/shared/mailer";

const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const composer = nodemailer.createTransport({
  streamTransport: true,
  buffer: true,
  newline: "windows",
  disableFileAccess: true,
  disableUrlAccess: true,
});

export interface GmailEmailConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  senderEmail: string;
}

export class GmailEmailAdapter implements EmailSender {
  private readonly oauth: OAuth2Client;

  constructor(
    private readonly config: GmailEmailConfig,
    private readonly fetchMessage: typeof fetch = fetch,
  ) {
    this.oauth = new OAuth2Client({
      clientId: config.clientId,
      clientSecret: config.clientSecret,
    });
    this.oauth.setCredentials({ refresh_token: config.refreshToken });
  }

  async send(message: EmailMessage): Promise<void> {
    const { token } = await this.oauth.getAccessToken().catch(() => {
      throw new Error("Gmail OAuth token refresh failed");
    });
    if (!token) {
      throw new Error("Gmail OAuth returned no access token");
    }
    const { message: mime } = await composer.sendMail({
      from: { name: message.fromName ?? "", address: this.config.senderEmail },
      to: { name: "", address: message.to },
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    const response = await this.fetchMessage(SEND_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ raw: mime.toString("base64url") }),
      signal: AbortSignal.timeout(15_000),
    });
    if (response.ok) {
      return;
    }
    const error = `Gmail send failed with status ${response.status}`;
    if (response.status === 400) {
      throw new EmailRejectedError(error, response.status);
    }
    throw new Error(error);
  }
}
