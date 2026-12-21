// roxtra_apikeys_*, _universes_list, _universe_from_place, _users_*, _user_* and _groups_search.
import { plain } from "../kit";
import { keys } from "./keys";
import { universes } from "./universes";
import { users } from "./users";
export { use } from "../../worker/host";

export const run = plain({ ...keys, ...universes, ...users });
