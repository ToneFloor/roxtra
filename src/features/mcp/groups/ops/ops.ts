// roxtra_servers, _configs, _analytics, _webhooks and _ads: what runs with the browser's login. The tools that need a saved key run in scripts/oc/ops.mjs.
import { runner } from "../kit";
import { ads } from "./ads";
import { analytics, configs } from "./configs";
import { servers } from "./servers";
import { webhooks } from "./webhooks";
export { use } from "../../worker/host";

export const run = runner({ "ops.servers": servers, "ops.configs": configs, "ops.analytics": analytics, "ops.webhooks": webhooks, "ops.ads": ads });
