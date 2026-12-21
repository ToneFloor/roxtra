/** Start a lazy part. Its feature waits with `when: { hover: "#rx-want-<part>" }`, so we "point at" an element that lives for a moment. Later
 *  calls reach the running feature as the same event. A page script can do this too: it opens a panel, which saves nothing without a real press. */
export function summon(part: "nav" | "editor" | "renew", detail = ""): void {
  const mark = document.createElement("i");
  mark.id = `rx-want-${part}`; mark.hidden = true; mark.dataset.rxTab = detail;
  document.documentElement.append(mark);
  mark.dispatchEvent(new Event("pointerover", { bubbles: true }));
  mark.remove();
}
