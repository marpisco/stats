import { handleRequest } from "./api";
import { refresh } from "./wakatime";

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
  async scheduled(controller, env, ctx) {
    const run = refresh(env, fetch, new Date(controller.scheduledTime)).catch((error: unknown) => {
      console.error("WakaTime refresh failed:", error instanceof Error ? error.message : "unknown error");
      throw error;
    });
    ctx.waitUntil(run);
  },
} satisfies ExportedHandler<Env>;
