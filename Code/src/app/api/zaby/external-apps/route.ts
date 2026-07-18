import { errorJson, noStoreJson } from "../../../../lib/zaby/http";
import {
  getAvailableExternalApps,
  ZabyStarterError,
} from "../../../../lib/zaby/server";

export const runtime = "nodejs";

export async function GET() {
  try {
    return noStoreJson({ externalApps: await getAvailableExternalApps() });
  } catch (error) {
    if (error instanceof ZabyStarterError) {
      return errorJson(error.code, error.message, error.status);
    }
    return errorJson(
      "ZABY_EXTERNAL_APP_DISCOVERY_FAILED",
      "Unable to load active Zaby external apps.",
      502,
    );
  }
}
