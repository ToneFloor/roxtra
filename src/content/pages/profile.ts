// /users/N/profile: every profile feature in ONE content script (document_idle). Import order = the old manifest order.
// Off by default: Queue join, imported only when its setting is on.
import "../profile";
import "../profileextras";
import "../usertags";
import "../btrProfile";
import "../cardHover";
import "../friendactions";
import { lazyWhen } from "./lazy";

lazyWhen("content/queuejoin-ui.js", (s) => !!s["queueJoin.enabled"]);
lazyWhen("content/completion-ui.js", (s) => !!s["completion.enabled"]);
lazyWhen("content/limiteds-ui.js", (s) => !!s["profile.limiteds"]);
// social links, Follows you, ID verification, community roles (RoValra ports, profileMore.ts)
lazyWhen("content/profilemore-ui.js", (s) => ["profile.socialLinks", "profile.followsYou", "profile.idVerified", "profile.ageChecked", "profile.communityRoles"].some((k) => !!s[k]));
lazyWhen("content/profileplaytime-ui.js", (s) => !!s["profile.playtime"]); // your own tracked playtime on your own profile (RoValra port, profilePlaytime.ts)
