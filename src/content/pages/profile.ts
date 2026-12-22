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
lazyWhen("content/rvtrade-ui.js", (s) => !!s["profile.sendTrade"] || !!s["plus.sendRobux"]); // Send Trade / Send Robux buttons (RoValra ports, rvTrade.ts)
// social links, Follows you, ID verification, community roles (RoValra ports, profileMore.ts)
// RoValra ports: tools row, community sort, name colour (profileTools.ts), status bubble, friend origin
lazyWhen("content/profiletools-ui.js", (s) => ["profile.links", "profile.avatarDownload", "profile.avatar3d", "profile.passes", "profile.hiddenGames", "profile.groupFilters", "profile.avatarCard", "profile.usernameColor"].some((k) => !!s[k]));
lazyWhen("content/status-ui.js", (s) => !!s["profile.status"]);
lazyWhen("content/friendorigin-ui.js", (s) => !!s["profile.friendedFrom"]);
lazyWhen("content/profilemore-ui.js", (s) => ["profile.socialLinks", "profile.followsYou", "profile.idVerified", "profile.ageChecked", "profile.communityRoles"].some((k) => !!s[k]));
lazyWhen("content/profileplaytime-ui.js", (s) => !!s["profile.playtime"]); // your own tracked playtime on your own profile (RoValra port, profilePlaytime.ts)
