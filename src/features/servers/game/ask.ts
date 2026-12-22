// Loaded when "Clear" is pressed: the window costs too much for the start of the page.
import { confirm } from "../../../ui/window.shared";

export const sureClear = (): Promise<boolean> => confirm({ title: "Clear your recent servers?", confirm: "Clear", danger: true, body: "The servers you joined in this experience are forgotten on this device." });
