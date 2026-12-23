// Which badges the viewer has. Asked in batches, once per badge. A failed answer stays "unknown", and may be asked again.
export type Ask = (ids: readonly number[]) => Promise<ReadonlyMap<number, string>>;

export function ownership(max = 100) {
  const known = new Map<number, string | null>(), asked = new Set<number>(), runs = new Set<() => void>();
  return {
    known: known as ReadonlyMap<number, string | null>,
    /** `run` after every answer. Returns the way to stop. */
    onChange(run: () => void): () => void { runs.add(run); return () => { runs.delete(run); }; },
    /** Rejects when a batch got no answer. `again`: also those you did not have; the old "no" stands until the new answer. */
    async want(ids: Iterable<number>, ask: Ask, again = false): Promise<void> {
      const need = [...new Set(ids)].filter((id) => !asked.has(id) && (again ? !known.get(id) : !known.has(id)));
      for (const id of need) asked.add(id);
      const groups = Array.from({ length: Math.ceil(need.length / max) }, (_, i) => need.slice(i * max, (i + 1) * max));
      await Promise.all(groups.map(async (group) => {
        const dates = await ask(group).finally(() => { for (const id of group) asked.delete(id); });
        for (const id of group) known.set(id, dates.get(id) ?? null);
        for (const run of [...runs]) run();
      }));
    },
  };
}
