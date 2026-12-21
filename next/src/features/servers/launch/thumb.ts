/** A picture the page already shows, from Roblox's picture server: the notice makes no request. "" otherwise. */
export function shownThumb(img: HTMLImageElement | null | undefined): string {
  const src = img?.complete && img.naturalWidth ? img.currentSrc || img.src : "";
  return /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(src) ? src : "";
}
