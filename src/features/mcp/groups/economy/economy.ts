// roxtra_wallet, _trades, _buy, _inventory, _private_servers, _group_payouts, _watch, _favorites.
// Money rule: every spend reads the live price again and refuses on any difference, passes Roblox's own guard fields, and goes through spend().
import { runner } from "../kit";
import { buy } from "./buy";
import { favorites } from "./favorites";
import { inventory } from "./inventory";
import { payouts } from "./payouts";
import { servers } from "./servers";
import { trades } from "./trades";
import { wallet } from "./wallet";
import { watch } from "./watch";
export { use } from "../../worker/host";
export { devexQuote } from "./devex";

export const run = runner({
  "eco.wallet": wallet, "eco.trades": trades, "eco.buy": buy, "eco.inventory": inventory, "eco.private_servers": servers,
  "eco.group_payouts": payouts, "eco.watch": watch, "eco.favorites": favorites,
});
