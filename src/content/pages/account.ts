// /my/account: the account-page features in ONE content script (document_idle). Import order = the old manifest order.
import "../accountsettings";
import "../unblock";
import "../creator";
import { lazyWhen } from "./lazy";

lazyWhen("content/accountmisc.js", (s) => !!(s["account.firstAccount"] || s["account.trustedCreator"] || s["account.themeSwitcher"]), true);
