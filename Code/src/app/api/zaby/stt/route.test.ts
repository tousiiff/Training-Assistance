import { afterEach, describe, expect, it, vi } from "vitest";

const API_KEY = "zaby_pk_server_only";

describe("POST /api/zaby/stt", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("forwards browser audio with the server-only API key", async () => {
    vi.stubEnv("ZABY_API_KEY", API_KEY);
    vi.stubEnv("ZABY_BASE_URL", "https://api.example.test");
    const upstream = vi.fn(async () =>
      Response.json({
        model: "@cf/openai/whisper-large-v3-turbo",
        text: "hello voice",
        word_count: 2,
      }),
    );
    vi.stubGlobal("fetch", upstream);
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/zaby/stt", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ audio: "AQID", task: "transcribe", vadFilter: true }),
      }),
    );

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toEqual({
      model: "@cf/openai/whisper-large-v3-turbo",
      text: "hello voice",
      word_count: 2,
    });
    expect(upstream).toHaveBeenCalledWith(
      "https://api.example.test/api/v1/provisioning/stt/transcriptions",
      expect.objectContaining({
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-zaby-api-key": API_KEY,
        },
        body: JSON.stringify({ audio: "AQID", task: "transcribe", vadFilter: true }),
      }),
    );
    expect(JSON.stringify(payload)).not.toContain(API_KEY);
  });

  it("rejects malformed input without calling upstream", async () => {
    vi.stubEnv("ZABY_API_KEY", API_KEY);
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/zaby/stt", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ audio: "", task: "summarize" }),
      }),
    );
    expect(response.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("returns a stable safe error for upstream failure", async () => {
    vi.stubEnv("ZABY_API_KEY", API_KEY);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("provider secret", { status: 502 })));
    const { POST } = await import("./route");
    const response = await POST(
      new Request("http://localhost/api/zaby/stt", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ audio: "AQID" }),
      }),
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({
      error: {
        code: "ZABY_STT_FAILED",
        message: "Unable to transcribe the recording.",
      },
    });
  });
});
