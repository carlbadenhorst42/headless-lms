import { waitUntil } from "@vercel/functions";
import slack from "./plugins/slack/index.js";
import { createApi } from "./create-api.js";

const { app, config, container } = await createApi({ integrations: [slack], waitUntil });

await container.pubsub?.start();
await container.chatHub?.start();
await app.listen({ port: config.port, host: config.host });

export default app.server;
