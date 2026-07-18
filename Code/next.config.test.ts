import { describe, expect, it } from "vitest";
import config from "./next.config";

describe("aiui-test permissions policy", () => {
  it("allows only same-origin microphone access and keeps camera denied", async () => {
    const entries = await config.headers?.();
    const policy = entries?.[0]?.headers.find((header) => header.key === "Permissions-Policy")?.value;
    expect(policy).toContain("microphone=(self)");
    expect(policy).toContain("camera=()");
  });
});
