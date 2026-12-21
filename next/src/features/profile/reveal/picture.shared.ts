// Asks for the rebuilt picture of a banned account, from any page. The part that builds it loads on the first question.
import { door } from "../late.shared";
const ask = door<{ id: number; done(url: string | null): void }>("picture");
/** null: not signed in, the setting is off, Roblox is busy, or the avatar can't be read. Never rejects. */
export const bannedPicture = (id: number): Promise<string | null> => new Promise((done) => { ask.go({ id, done }); setTimeout(done, 90_000, null); });
/** For the part that builds them. */
export const onPicture = ask.open;
