import { setGlobalOptions } from "firebase-functions/v2/options";

// Import before any trigger is declared, including triggers re-exported by index.
setGlobalOptions({ region: "us-central1", minInstances: 0, maxInstances: 5 });
