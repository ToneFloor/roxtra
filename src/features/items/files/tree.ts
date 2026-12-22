// The open part of a model as flat rows, in reading order. No function calls itself: a file can be 20,000 levels deep.
import type { RNode } from "./rbxm.shared";
export type Row = { node: RNode; depth: number };
export function openRows(roots: readonly RNode[], open: ReadonlySet<RNode>): Row[] {
  const out: Row[] = [], todo: Row[] = roots.map((node) => ({ node, depth: 0 })).reverse();
  for (let r; (r = todo.pop()); ) {
    out.push(r);
    if (open.has(r.node)) for (let i = r.node.children.length; i--; ) todo.push({ node: r.node.children[i]!, depth: r.depth + 1 });
  }
  return out;
}
