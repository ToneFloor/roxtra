/** A setting's id in three characters, for the lists every page reads (OFF, LATER), where they stand side by side. The build stops when an on switch and an off one share a code. */
export const codeOf = (id: string): string => { let n = 0; for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 46656; return n.toString(36).padStart(3, "0"); };
