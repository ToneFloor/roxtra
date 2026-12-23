// What Roblox's profile service says about a person. Two features read a part of it. Both ask for both parts, so the core sends one question.
import { read, type Life } from "../../core/net";
import { obj, type Obj } from "./parse.shared";

/** One part of a profile, as Roblox sends it to who is logged in. null: it is not in the answer. */
export const profilePart = (life: Life, uid: number, part: "About" | "UserProfileHeader"): Promise<Obj | null> => read(life, "https://apis.roblox.com/profile-platform-api/v1/profiles/get", { private: true, maxAge: 300_000, retry: false,
  body: { profileId: String(uid), profileType: "User", components: [{ component: "About" }, { component: "UserProfileHeader" }], includeComponentOrdering: false }, parse: (v) => obj(obj(obj(v)?.["components"])?.[part]) });
