import { afterEach, describe, expect, it, vi } from "vitest";
import { transcribeAudio } from "./speech-transcription";

describe("browser speech transcription", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("base64 encodes audio and returns trimmed transcript text", async () => {
    const request = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      expect(body).toEqual({
        audio: Buffer.from("voice").toString("base64"),
        task: "transcribe",
        vadFilter: true,
      });
      return Response.json({ text: "  dictated text  " });
    });
    vi.stubGlobal("fetch", request);
    await expect(transcribeAudio(new Blob(["voice"]))).resolves.toBe("dictated text");
    expect(request).toHaveBeenCalledWith("/api/zaby/stt", expect.objectContaining({ method: "POST" }));
  });

  it("rejects empty recordings before calling the API", async () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    await expect(transcribeAudio(new Blob())).rejects.toThrow("No audio");
    expect(request).not.toHaveBeenCalled();
  });
});
