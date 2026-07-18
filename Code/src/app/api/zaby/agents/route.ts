import { errorJson, noStoreJson } from "../../../../lib/zaby/http";
import {
  getAvailableAgents,
  ZabyStarterError,
} from "../../../../lib/zaby/server";

export const runtime = "nodejs";

export async function GET() {
  try {
    return noStoreJson({ agents: await getAvailableAgents() });
  } catch (error) {
    if (error instanceof ZabyStarterError) {
      return errorJson(error.code, error.message, error.status);
    }
    return errorJson(
      "ZABY_AGENT_DISCOVERY_FAILED",
      "Unable to load available Zaby agents.",
      502,
    );
  }
}
