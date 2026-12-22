const urls = new WeakMap<object, string>();
/** The games you opened last. Roblox's own page sends one number per visit, so does this: ask.feature.ts and the Continue row share one answer, and coming
 *  back to Home gets a new one. `visit`: ctx.page. */
export const recentUrl = (visit: object): string => {
  const url = urls.get(visit) ?? `https://apis.roblox.com/search-landing-page-api/v1?sessionId=${crypto.randomUUID()}`;
  urls.set(visit, url);
  return url;
};
