// f/look-messages.js, built by ../build.mjs: the message rules with the built-in list. Reach it through `greetings()` in public.shared.ts.
import { LINES } from "rx:look-messages";
import { messagePool, pickMessage } from "./motd";
export { fillMessage, usesName } from "./motd";

/** The next message as a template (`fillMessage` puts the names in), or null for none. `last`: the template shown on the page before. */
export const nextMessage = (source: string, mine: string, last: string | null): string | null => pickMessage(messagePool(source, LINES, mine), last);
