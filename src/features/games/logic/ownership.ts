// Which badges the viewer has. Asked in batches, once per badge; a failed answer stays "unknown" and is never asked again by itself.
export type Ask = (ids: readonly number[]) => Promise<ReadonlyMap<number, string> | null>;

export function ownership(max = 100) {
  const known = new Map<number, string | null>(), asked = new Set<number>(), runs = new Set<() => void>();
  return {
    known: known as ReadonlyMap<number, string | null>,
    /** `run` after every answer. Returns the way to stop. */
    onChange(run: () => void): () => void { runs.add(run); return () => { runs.delete(run); }; },
    async want(ids: Iterable<number>, ask: Ask): Promise<void> {
      const need = [...new Set(ids)].filter((id) => !known.has(id) && !asked.has(id));
      for (const id of need) asked.add(id);
      const groups = Array.from({ length: Math.ceil(need.length / max) }, (_, i) => need.slice(i * max, (i + 1) * max));
      await Promise.all(groups.map(async (group) => {
        const dates = await ask(group).catch(() => null);
        if (!dates) return;
        for (const id of group) known.set(id, dates.get(id) ?? null);
        for (const run of [...runs]) run();
      }));
    },
    /** The user did something: what failed may be asked again. */
    retry(): void { for (const id of [...asked]) if (!known.has(id)) asked.delete(id); },
  };
}
