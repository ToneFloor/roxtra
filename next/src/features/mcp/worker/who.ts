// Which account is signed in, asked once per login: the mark is a hash of the login cookie, so another account or a renewed login asks again.
import { loginMark } from "./accounts";
import { type Fetch, refusal, request } from "./roblox";
import { fail, type Failure, isObj, posInt } from "./value";

let known: { mark: string; id: number } | null = null;
export async function me(f: Fetch): Promise<number | Failure> {
  const mark = await loginMark();
  if (mark && known?.mark === mark) return known.id;
  const r = await request("https://users.roblox.com/v1/users/authenticated", {}, f);
  if (!r.ok) return refusal(r);
  const id = isObj(r.data) ? posInt(r.data.id) : null;
  if (!id) return fail("signed_out", "Could not tell which account is signed in to Roblox in the browser.");
  if (mark && mark === await loginMark()) known = { mark, id };
  return id;
}
