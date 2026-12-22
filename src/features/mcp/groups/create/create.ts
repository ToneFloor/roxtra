// roxtra_upload, _listing, _creations, _badge, and the browser's part of _cloud_assets and _creator_store.
// Every fee is read again before it is paid, and paid through the payment record.
import { runner, withFile } from "../kit";
import { cloudAssets, creatorStore } from "./assets";
import { badge } from "./badge";
import { creations } from "./creations";
import { listing } from "./listing";
import { upload } from "./upload";
export { use } from "../../worker/host";

export const run = withFile(runner({
  "create.upload": upload, "create.listing": listing, "create.creations": creations, "create.badge": badge, "create.cloud_assets": cloudAssets, "create.creator_store": creatorStore,
}));
