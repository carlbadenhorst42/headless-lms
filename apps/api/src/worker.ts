import { closeOnSignals } from "@headless-lms/server";
import { createApi } from "./create-api.js";

const { app, container } = await createApi();

await app.ready();
closeOnSignals(app);
await container.automationEngine.start();
container.outboxRelay.start();
void container.organizations.auditRoleKeys().catch((err: unknown) => {
  container.logger.error("role key audit failed", { err });
});
