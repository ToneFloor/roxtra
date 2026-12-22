// In its own file so that /my/account does not load all of public.ts for one word.
/** On /my/account: dispatch it on `window`, cancelable. Cancelled means the dashboard opened in place; else go to CREATOR_URL. */
export const CREATOR_EVENT = "roxtra:open-creator";
