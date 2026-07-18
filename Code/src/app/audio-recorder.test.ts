import { afterEach, describe, expect, it, vi } from "vitest";
import { createAudioRecorder, getMicrophoneErrorMessage } from "./audio-recorder";

describe("audio recorder", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("records supported audio and releases microphone tracks", async () => {
    const stopTrack = vi.fn();
    vi.stubGlobal("navigator", {
      mediaDevices: {
        getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: stopTrack }] })),
      },
    });
    class RecorderMock extends EventTarget {
      static isTypeSupported(type: string) { return type === "audio/webm;codecs=opus"; }
      state: RecordingState = "inactive";
      mimeType = "audio/webm;codecs=opus";
      start() { this.state = "recording"; }
      stop() {
        this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: new Blob(["voice"]) }));
        this.state = "inactive";
        this.dispatchEvent(new Event("stop"));
      }
    }
    vi.stubGlobal("MediaRecorder", RecorderMock);
    const recorder = createAudioRecorder();
    await recorder.start();
    const blob = await recorder.stop();
    expect(blob.type).toBe("audio/webm;codecs=opus");
    expect(await blob.text()).toBe("voice");
    expect(stopTrack).toHaveBeenCalledOnce();
  });

  it("provides an actionable permission error", () => {
    expect(getMicrophoneErrorMessage(new DOMException("blocked", "NotAllowedError"))).toContain("Microphone access is blocked");
  });
});
