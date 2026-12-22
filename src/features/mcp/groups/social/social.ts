// roxtra_friends, _messages, _play, _avatar, _outfits, _profile, _group_settings, _group_moderation.
import { runner } from "../kit";
import { avatar } from "./avatar";
import { settings } from "./community";
import { friends } from "./friends";
import { messages } from "./messages";
import { moderation } from "./moderation";
import { outfits } from "./outfits";
import { play } from "./play";
import { profile } from "./profile";
export { use } from "../../worker/host";

export const run = runner({
  "social.friends": friends, "social.messages": messages, "social.play": play, "social.avatar": avatar, "social.outfits": outfits,
  "social.profile": profile, "social.group_settings": settings, "social.group_moderation": moderation,
});
