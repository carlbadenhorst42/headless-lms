import { fileURLToPath } from "node:url";
import { buildServer, createContainer, type BuildContainerOptions } from "@headless-lms/server";
import { MarkdownBodyParser } from "@headless-lms/adapter-body-markdown";
import { ResendEmailAdapter } from "@headless-lms/adapter-email-resend";
import { MinioStorageAdapter } from "@headless-lms/adapter-storage-minio";
import { HatchetAutomationEngine } from "@headless-lms/adapter-workflow-hatchet";
import { ReactEmailTemplateRenderer } from "@headless-lms/adapter-email-templates";
import { PushAdapter } from "@headless-lms/adapter-push";
import { PostgresPubSub } from "@headless-lms/adapter-pubsub-postgres";
import { FileSinkEmailAdapter } from "@headless-lms/adapter-defaults/email";
import {
  loadEmailConfig,
  loadEmailSinkDir,
  loadPushConfig,
  loadServerConfig,
  loadStorageConfig,
} from "./config.js";

export async function createApi({
  integrations,
  waitUntil,
}: Pick<BuildContainerOptions, "integrations" | "waitUntil"> = {}) {
  const config = loadServerConfig();
  const emailConfig = loadEmailConfig();
  const emailSinkDir = loadEmailSinkDir();
  const pushConfig = loadPushConfig();
  const container = await createContainer(config, {
    waitUntil,
    integrations,
    pluginsDir: fileURLToPath(new URL("./plugins/", import.meta.url)),
    adapters: {
      email: emailSinkDir
        ? new FileSinkEmailAdapter(emailSinkDir)
        : emailConfig && new ResendEmailAdapter(emailConfig),
      storage: new MinioStorageAdapter(loadStorageConfig()),
      templates: new ReactEmailTemplateRenderer(),
      workflows: (logger) => new HatchetAutomationEngine(undefined, logger),
      push: pushConfig,
      pushSender: new PushAdapter(pushConfig),
      pubsub: (logger) =>
        new PostgresPubSub({ connectionString: config.pubsubDatabaseUrl, logger }),
      bodyParser: new MarkdownBodyParser(),
    },
  });
  const app = await buildServer(config, container);
  return { app, config, container };
}
