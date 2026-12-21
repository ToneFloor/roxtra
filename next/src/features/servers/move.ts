import { reorder } from "../../ui/flow.shared";

/** The kit's reorder, for a list that may be in a closed part of the view: there is nothing to see there, so it just changes.
 *  (reorder takes every row of a list outside the page for a removed one and drops it.) */
export const move = (list: HTMLElement, change: () => void): void => { if (list.isConnected) void reorder(list, change); else change(); };
