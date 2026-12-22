// background.js.
import { MODULES } from "rx:worker";
import * as worker from "./index";
import { startParts } from "./parts";
import { startShell } from "./shell";
import { startUpdater } from "./updates";

startParts((file, name) => { if (file !== "worker") throw new Error(`${file} is not in the worker`); return (worker as Record<string, unknown>)[name]; });
startUpdater(startShell(MODULES).busy);
