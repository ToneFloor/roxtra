import type { OwnPage } from "./api";

export const ownPage: OwnPage = (mode) => {
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const draw = () => { const d = mode ? mode === "dark" : dark.matches; document.body.classList.toggle("dark-theme", d); document.body.classList.toggle("light-theme", !d); };
  dark.addEventListener("change", draw);
  draw();
  return (next) => { mode = next; draw(); };
};
