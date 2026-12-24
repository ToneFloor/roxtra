// Loaded when "Clear" is pressed: the window costs too much for the start of the page.
import { confirm } from "../../../ui/window.shared";

export const sureClear = (signal: AbortSignal): Promise<boolean> => confirm({ signal, title: "Clear your recent servers?", confirm: "Clear", danger: true, body: "The servers you joined in this game are forgotten on this device." });
