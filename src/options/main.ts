import { mountOptions } from "./options";
import { h } from "../shared/dom";

void mountOptions(document.body).catch(() => {
  document.body.replaceChildren(h("p", { role: "alert" }, "Could not load Roxtra settings. ",
    h("button", { type: "button", onclick: () => location.reload() }, "Try again")));
});
