// What other areas may use from Home and friends. Rules and shapes only: nothing here runs on import, asks Roblox or writes.
export { PINS, normalizePins, pinOrder } from "./data/pins";
export { CATS, categoriesOf, isBest, normalizeCats, titleOf, type Category, type CategoryState } from "./data/cats";
/** For the settings export and import (settings-ui). Read `have` and write `set` inside ONE locked update, or an edit in another tab is lost.
 *  Tell the user about `left`: it says in words what did not fit. */
export { collectFriendData, FRIEND_DATA_KEY, isFriendDataKey, mergeFriendData, type FriendExport, type FriendMerge } from "./data/friendData";
/** Status texts, the same words on Home, profiles and the hover card. */
export { presenceHref, presenceMap, statusLine, type Kind, type Presence } from "./data/presence";
/** Roblox's friend cards, for one more quiet line on them: `putLast(card, line)`, after `.rx-fc-tags` when it is there. */
export { CARD, cardId, isBanned, onFriends, ownPage, putLast } from "./friends/cards";
