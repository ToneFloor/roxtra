// Only in `node next/build.mjs --test`: every closed root our scripts make is open, so a test can look inside. rx-test-build
const attach = Element.prototype.attachShadow;
Element.prototype.attachShadow = function (o) { return attach.call(this, { ...o, mode: "open" }); };
document.documentElement?.setAttribute("data-rx-test", "rx-test-build");
export {};
