// roxtra_group_moderation. assign_role and unassign_role run in the helper with the user's own key.
import { clampLimit, type Obj, qs } from "../../worker/value";
import { cursor, ids, maybeFlag, oneOf, single, size, text, whole, wordId } from "../args";
import { call, idOf, req, type Tools, wrong } from "../kit";

const at = (p: Obj, path: string): string => `https://groups.roblox.com/v1/groups/${idOf(p, "groupId")}/${path}`;
const page = (p: Obj, max?: number): string => qs({ limit: size(p, 25, max), cursor: cursor(p) });
const relation = (p: Obj): string => `relationships/${oneOf(p, "relationship", ["allies", "enemies"])}`;
const requests = (p: Obj): string => relation(p).endsWith("allies") ? "relationships/allies/requests" : wrong("Only allies have requests: an enemy is set without one. Use relationship allies, or leave requests out.");
const forum = (p: Obj): string => `forums/${wordId(p, "categoryId")}/posts`;
const words = (p: Obj): Obj => ({ title: text(p, "title", 200), content: text(p, "content", 10_000) });

export const moderation: Tools[string] = {
  decline_join: call((p) => { single(p, "userId", "userIds"); return p.userIds !== undefined ? req("DELETE", at(p, "join-requests"), { UserIds: ids(p, "userIds") }) : req("DELETE", at(p, `join-requests/users/${idOf(p, "userId")}`)); }),
  bans: call((p) => req("GET", at(p, "bans") + page(p))),
  ban: call((p) => req("POST", at(p, `bans/${idOf(p, "userId")}`), {})),
  unban: call((p) => req("DELETE", at(p, `bans/${idOf(p, "userId")}`))),
  keywords: call((p) => req("GET", at(p, "blocked-keywords") + page(p))),
  /** Adding takes several at once, separated by commas; changing takes one. */
  keyword_add: call((p) => req("POST", at(p, "blocked-keywords"), { keywords: text(p, "keyword", 1000), isPrivate: maybeFlag(p, "isPrivate") ?? false })),
  keyword_update: call((p) => req("PATCH", at(p, `blocked-keywords/${idOf(p, "keywordId")}`), { keyword: text(p, "keyword", 100), isPrivate: maybeFlag(p, "isPrivate") ?? false })),
  keyword_delete: call((p) => req("DELETE", at(p, `blocked-keywords/${idOf(p, "keywordId")}`))),
  forums: call((p) => req("GET", at(p, "forums") + qs({ archived: maybeFlag(p, "archived") ?? false, limit: size(p, 25, 25), cursor: cursor(p) }))),
  forum_posts: call((p) => req("GET", at(p, forum(p)) + (p.pinned === true ? "/pinned" : "") + qs({ includeCommentCount: true, limit: size(p, 25, 25), cursor: cursor(p) }))),
  forum_comments: call((p) => req("GET", at(p, `${forum(p)}/${wordId(p, "postId")}/comments`) + page(p, 25))),
  announcements: call((p) => req("GET", at(p, "announcements") + page(p, 25))),
  announcement_draft: call((p) => req("POST", at(p, "announcements/drafts"), words(p))),
  announcement_publish: call((p) => req("POST", at(p, `announcements/drafts/${wordId(p, "draftId")}/publish`) + qs({ sendNotifications: maybeFlag(p, "sendNotifications") ?? false }))),
  announcement_update: call((p) => req("PATCH", at(p, `announcements/${wordId(p, "announcementId")}`), words(p))),
  announcement_delete: call((p) => req("DELETE", at(p, `announcements/${wordId(p, "announcementId")}`))),
  relationships: call((p) => req("GET", at(p, p.requests === true ? requests(p) : relation(p)) + qs({ StartRowIndex: p.startIndex === undefined ? 0 : whole(p, "startIndex"), MaxRows: clampLimit(p.limit, 50) }))),
  relationship_request: call((p) => req("POST", at(p, `${relation(p)}/${idOf(p, "otherGroupId")}`))),
  relationship_accept: call((p) => req("POST", at(p, `${requests(p)}/${idOf(p, "otherGroupId")}`))),
  relationship_decline: call((p) => req("DELETE", at(p, `${requests(p)}/${idOf(p, "otherGroupId")}`))),
  relationship_remove: call((p) => req("DELETE", at(p, `${relation(p)}/${idOf(p, "otherGroupId")}`))),
};
