import { closeOnSignals } from "@headless-lms/server";
import { createApi } from "./create-api.js";

const { app, config, container } = await createApi();

try {
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
closeOnSignals(app);

await container.pubsub?.start();
await container.chatHub?.start();
container.outboxRelay.start();
container.organizations.auditRoleKeys().catch((err) => {
  container.logger.error("role key audit failed", {
    err: err instanceof Error ? err : new Error(String(err)),
  });
});
container.automationEngine.start().catch((err) => {
  container.logger.error("automation engine failed to start", {
    err: err instanceof Error ? err : new Error(String(err)),
  });
});
