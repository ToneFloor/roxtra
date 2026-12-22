/** What the owner can turn on, with its words. */
export declare const SWITCHES: Readonly<Record<string, string>>;
export declare const NEVER_ARGS: readonly string[];
/** Why a guest may not make this call, null when they may. `stepOp`: the op a batch step names. */
export declare function whyNot(allow: readonly string[], op: string, p: unknown, stepOp: (step: Record<string, unknown>) => string | null | undefined): string | null;
