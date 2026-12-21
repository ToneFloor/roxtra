// look/steps as the area's one writer sees it inside the editor (build.mjs puts it there): the same, with the editor's own table of allowed changes.
// The worker checks every change against the same table once more.
export * from "../../look/steps";
export { allowed as assertAllowedStep } from "../steps";
