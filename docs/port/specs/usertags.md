# User tags: which signals are real (checked 2026-12-15, logged out, public endpoints)

| Tag | Signal used | Verified live? |
|---|---|---|
| Verified | `POST apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles` body `{userIds, fields:["isVerified","hasRobloxSubscription"]}` -> `profileDetails[].isVerified` | Yes: user 1 and 3991272 true, 26542 false. Same value Roblox shows on the profile page. |
| Roblox Plus | same call, `hasRobloxSubscription` | Yes, boolean returned logged out (builderman 156 = true, Roblox 1 = false). |
| Roblox Staff | membership of group 1200769 "Official Group of Roblox" (roles Team Member, Intern, Town Hall..., Group Lead, Core). Per user: `GET groups.roblox.com/v2/users/{id}/groups/roles`; roster: `GET groups.roblox.com/v1/groups/1200769/users?limit=100` (30 pages, 2874 members). | Yes: 26542 Guru = Team Member, 21557 Games = Core. Idea from RoValra, which uses the same group id. |
| Video Star | membership of group 4199740 "Roblox Video Stars" (roles Video Star 638, Admin 3, Owner 1). Same two endpoints (8 roster pages, 642 members). | Yes: 3991272 Pokediger1 = Video Star; roster lists verified creators. |
| New account / Veteran | `GET users.roblox.com/v1/users/{id}` -> `created` (profiles, logged out OK). In lists: logged-in `multiProfileInsights` insight 6 (existing parser in shared/profileextras.ts). | users API yes. Insights: **mock only**, needs login (logged out it answers 403 then "Authentication token is missing"). |
| Banned | `isBanned` in users API (profiles) and in friend-request rows | Request rows: mock only. A banned player's profile page is a 404 (banned.ts handles it), so the chip row cannot mount there. |
| Friend / mutual | profile-platform `UserProfileHeader.viewerRelationship.friendshipStatus` and `counts.mutualFriendsCount` (needs login); mutual in requests comes from the request row | **Not verified**: logged out they are empty; the status string for "friends" is assumed to be Friends (matched case-insensitively). Mock only. |

## Signals that do NOT work
- `UserProfileHeader.isRobloxAdmin` (profile-platform batch/get): false for every known staff member checked logged out (26542, 21557, 29373363, 33067469). RoValra patches this flag client-side from group 1200769 membership, which confirms the group is the signal that exists.
- `accountinformation.roblox.com/v1/users/{id}/roblox-badges` (the old Administrator badge list): 404 NotFound for every id tried (1, 156, 261, 21557, 26542, 3991272, 931398675).
- The profile page shows no Administrator badge for 26542 (checked in the DOM).
- Roblox has no "Star Creator" group or badge separate from "Roblox Video Stars" that search finds. Treating Star Creator == Video Star is an assumption; the chip says Video Star.

## Limits and caveats
- get-profiles takes at most 200 ids; above that it answers 200 with an EMPTY list (checked: 201, 250, 256, 300, 400, 500, 1000 all empty). Roxtra batches 100 and never stores "false" for ids missing from a reply.
- profile-platform batch/get allows only 25 ids per call (100 -> 400), so it is only used for one profile.
- Group membership may not be exhaustive (a member can leave, or Roblox can hide groups), and the staff group includes interns: the tooltip says it is not proof of employment.
- Cost: per-user `groups/roles` costs one request per user; rosters cost ~38 requests once a day. Roxtra uses per-user up to 40 users, the roster above that, cached 24 h (cache capped at 4000 users).
