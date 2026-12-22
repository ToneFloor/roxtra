// Real names by id. A file of its own: core's lookups are 3.4 KB, and nothing at the start of a profile needs a name.
import type { Ctx } from "../../core";
import { person } from "../../core/lookups";
import { parsePeople, type Person } from "./parse.shared";

/** Real names, also of banned people. An id Roblox has no real name for is missing; a failed request rejects. */
export const people = async (life: Pick<Ctx, "signal">, ids: readonly number[]): Promise<Map<number, Person>> =>
  new Map((await Promise.all([...new Set(ids)].map((n) => person(life, n)))).flatMap((p) => p ? parsePeople({ data: [p] }) : []).map((p) => [p.id, p]));
