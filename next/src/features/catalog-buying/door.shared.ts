// Our heavy parts load when somebody asks for them: `want` puts a marker in the page, the core sees it and starts the feature behind it, and
// that feature answers with `open`. A page script can add a marker too: it only loads a file.
type Door = { value?: unknown; waits: ((v: unknown) => void)[]; mark?: HTMLElement };
const doors = new Map<string, Door>();
const door = (name: string): Door => { let d = doors.get(name); if (!d) doors.set(name, d = { waits: [] }); return d; };

/** The part behind `name`, loaded now if needed. Rejects when it doesn't come (its setting is off, or the file can't be read). */
export function want<T>(name: string): Promise<T> {
  const d = door(name);
  if (d.value !== undefined) return Promise.resolve(d.value as T);
  return new Promise((resolve, reject) => {
    const late = setTimeout(() => { d.waits.splice(d.waits.indexOf(got), 1); d.mark?.remove(); reject(new Error(`ROXTRA could not load ${name}. Reload the page and try again.`)); }, 10_000);
    const got = (v: unknown) => { clearTimeout(late); resolve(v as T); };
    d.waits.push(got);
    if (d.mark?.isConnected) return;
    const mark = d.mark = document.createElement("i");
    mark.setAttribute("data-rx-want", name);
    mark.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
    document.documentElement.append(mark);
  });
}
/** In the feature behind it. Returns the way to close it again: `ctx.undo(open("pay", value))`. */
export function open(name: string, value: unknown): () => void {
  const d = door(name);
  d.value = value; d.mark?.remove();
  for (const w of d.waits.splice(0)) w(value);
  return () => { delete d.value; };
}
