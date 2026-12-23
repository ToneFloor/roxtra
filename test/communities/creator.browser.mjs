// Creator dashboard: node build.mjs --test && RX_OUT=dist-test node test/communities/creator.browser.mjs
// Breaks if: plain /my/account asks something, the link does not open it or opens it again after a reload, a private game has no mark, an unknown number is
// drawn as 0, a column of the games is cut or out of sight, a payout looks like income, streamer mode takes a balance for an amount or the other way round, or anything but reads is sent.
import { noWindow, pick, press, run, sameAs } from "./kit.mjs";
import { accountPage, routes } from "./mocks.mjs";

await run("creator", {}, async (b, check, step) => {
  const same = sameAs(check), log = [], writes = [], all = routes(log, writes);
  await step("plain /my/account", async () => {
    const plain = await b.page("/my/account", accountPage, all);
    await plain.waitForTimeout(800);
    same("asks nothing for us", log.filter((l) => /develop|economy|transaction/.test(l)), []);
  });

  let page, win;
  /** The open dashboard. A step that stopped closes it, so then a new one. */
  const open = async () => { if (page && await win.count()) return; page = await b.page("/my/account?roxtra=creator#!/info", accountPage, all); win = page.locator("dialog[open]").first(); await win.getByText("Zulu Obby").first().waitFor(); };
  const tile = (name, value) => win.locator(".tile", { hasText: name }).getByText(value, { exact: true }).first().waitFor({ state: "attached" }), money = () => press(win.getByRole("tab", { name: "Money" }));
  /** What streamer mode calls the number in each of these tiles. */
  const parts = (...names) => Promise.all(names.map((n) => win.locator(".tile", { hasText: n }).first().evaluate((e) => e.closest("[data-rx-private]")?.dataset.rxPrivate ?? "not hidden")));
  await step("experiences", async () => {
    await open();
    const url = new URL(page.url()); same("a reload does not open it again", [url.search, url.hash], ["", "#!/info"]);
    const cells = await win.locator(".k-rw").evaluateAll((l) => l.map((r) => [...r.children].map((c) => c.innerText.trim())));
    check("a game with its players", /Zulu Obby/.test(cells[0]?.[0]) && cells[0][1] === "12", JSON.stringify(cells[0]));
    check("a private game has its mark, and unknown is not 0", /Alpha Tycoon\s*Private/.test(cells[1]?.[0]) && cells[1][1] === "?", JSON.stringify(cells[1]));
    await win.getByText("so the totals are too low").waitFor();
    same("every column is in sight and none is cut", await win.locator(".scroll").first().evaluate((e) => [e, ...e.querySelectorAll("[role=columnheader],[role=cell]")].filter((x) => x.scrollWidth > x.clientWidth).map((x) => `${x.textContent.slice(0, 40)}: ${x.scrollWidth} in ${x.clientWidth}`)), []);
  });
  await step("your money", async () => { await open(); await money(); await tile("Creator income", "R$ 150"); same("earned, its worth and spent are amounts", await parts("Creator income", "At DevEx rate", "Spent on purchases"), ["amounts", "amounts", "amounts"]); });
  await step("a community's money", async () => {
    await open(); await pick(page, win, "Owner", "Robin");
    await page.waitForTimeout(500); // the tabs of the owner before are leaving
    await money(); await tile("Community funds", "R$ 12,345"); await tile("Pending", "R$ 100");
    same("the funds and their worth are a balance, the rest amounts", await parts("Community funds", "At DevEx rate", "Revenue", "Pending"), ["robux", "robux", "amounts", "amounts"]);
    await pick(page, win, "Kind", "Payouts");
    await win.getByText("-R$ 70", { exact: true }).waitFor(); // a payout leaves
  });
  await step("only reads, and it closes", async () => {
    await open();
    // icons, names and who is online are asked for with a body, but change nothing
    same("nothing but reads", log.filter((l) => !/^(GET|OPTIONS) /.test(l) && !/^POST (thumbnails|presence|users)\//.test(l)), []); same("no writes", writes, []);
    await page.keyboard.press("Escape"); await noWindow(page);
  });
});
