// roxtra_webhooks. The address of a webhook often is its password (Discord, Slack), so only its host is ever shown.
import { type Obj } from "../../worker/value";
import { given, maybeText, oneOf, text, wordId } from "../args";
import { type Action, call, idOf, req, wrong } from "../kit";
import { AP, hiding, look } from "./shared";

const HOOKS = `${AP}/webhook-configuration/v1`, one = (p: Obj) => `${HOOKS}/webhooks/${wordId(p, "webhookId")}`;
function owned(p: Obj): string {
  const by = Object.entries({ userId: "users", groupId: "groups", universeId: "universes" }).filter(([k]) => p[k] !== undefined);
  return by.length === 1 ? `${HOOKS}/${by[0]![1]}/${idOf(p, by[0]![0])}/webhooks` : wrong("Give exactly one of userId, groupId or universeId.");
}
function config(p: Obj) {
  const webhookUrl = text(p, "url", 2000), events = p.eventTypes;
  if (!URL.canParse(webhookUrl) || new URL(webhookUrl).protocol !== "https:") wrong("url must be an https URL.");
  if (events !== undefined && !(Array.isArray(events) && events.length <= 50 && events.every((x) => typeof x === "string" && x && x.length <= 200))) wrong("eventTypes must be a list of event names.");
  return { webhookConfiguration: { ...(events ? { eventTypes: events } : {}), webhookConfigurationParameters: {
    webhookUrl, ...(p.secret === undefined ? {} : { sharedSecret: maybeText(p, "secret", 200, 1) }), isEnabled: p.enabled !== false, name: text(p, "name", 200),
    contentType: "Json", ...given(p, ["contentType"], () => oneOf(p, "contentType", ["Json", "FormUrlEncoded"])) } } };
}
const host = (v: string): string => URL.canParse(v) ? `${new URL(v).origin}/…` : "…";
export const webhooks: Record<string, Action> = hiding((k, v) => k === "webhookUrl" && typeof v === "string" ? host(v) : k === "sharedSecret" && v ? "(hidden)" : undefined, {
  list: look((p) => req("GET", owned(p))),
  get: look((p) => req("GET", one(p))),
  create: call((p) => req("POST", owned(p), config(p))),
  update: call((p) => req("PUT", one(p), config(p))),
  delete: call((p) => req("DELETE", one(p))),
  test: call((p) => req("POST", `${HOOKS}/webhooks/event/trigger`, config(p))),
});
