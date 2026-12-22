/** A setting's id in two characters, for the list every page reads (LATER). Two ids can share a code: that costs one needless fetch, nothing else. */
export const codeOf = (id: string): string => { let n = 0; for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 1296; return n.toString(36).padStart(2, "0"); };
