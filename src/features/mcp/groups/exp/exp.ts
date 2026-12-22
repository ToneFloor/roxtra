// roxtra_experience, _experience_media, _places, _game_store, _collaborators, _localization, _experience_comms, _ownership_transfer.
import { runner, withFile } from "../kit";
import { experience, places } from "./experience";
import { media } from "./media";
import { collaborators, transfer } from "./people";
import { store } from "./store";
import { comms, localization } from "./words";
export { use } from "../../worker/host";

export const run = withFile(runner({
  "exp.experience": experience, "exp.experience_media": media, "exp.places": places, "exp.game_store": store,
  "exp.collaborators": collaborators, "exp.localization": localization, "exp.experience_comms": comms, "exp.ownership_transfer": transfer,
}));
