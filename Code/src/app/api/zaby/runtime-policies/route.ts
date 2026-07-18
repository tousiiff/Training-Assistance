import { errorJson, noStoreJson } from "../../../../lib/zaby/http";
import {
  getAvailableRuntimePolicies,
  ZabyStarterError,
} from "../../../../lib/zaby/server";

export const runtime = "nodejs";

export async function GET() {
  try {
    return noStoreJson({
      runtimePolicies: await getAvailableRuntimePolicies(),
    });
  } catch (error) {
    if (error instanceof ZabyStarterError) {
      return errorJson(error.code, error.message, error.status);
    }
    return errorJson(
      "ZABY_RUNTIME_POLICY_DISCOVERY_FAILED",
      "Unable to load active Zaby runtime policies.",
      502,
    );
  }
}
