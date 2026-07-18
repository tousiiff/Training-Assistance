export interface AudioRecorder {
  start(): Promise<void>;
  stop(): Promise<Blob>;
  dispose(): void;
}

export function getMicrophoneErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "Microphone access is blocked. Allow it in your browser's site settings, then try again.";
    }
    if (error.name === "NotFoundError") {
      return "No microphone was found. Connect one and try again.";
    }
    if (error.name === "NotReadableError" || error.name === "AbortError") {
      return "The microphone is busy or unavailable. Close other apps using it, then try again.";
    }
  }
  return error instanceof Error
    ? error.message
    : "Voice dictation could not start. Please try again.";
}

export function createAudioRecorder(): AudioRecorder {
  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let chunks: Blob[] = [];

  const cleanup = () => {
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
    recorder = null;
    chunks = [];
  };

  return {
    async start() {
      if (!navigator.mediaDevices?.getUserMedia || !globalThis.MediaRecorder) {
        throw new Error("Voice dictation is not supported in this browser.");
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      chunks = [];
      const mimeType = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
      ].find((type) => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      });
      recorder.start();
    },
    stop() {
      return new Promise<Blob>((resolve, reject) => {
        if (!recorder || recorder.state === "inactive") {
          reject(new Error("No voice recording is active."));
          return;
        }
        const activeRecorder = recorder;
        activeRecorder.addEventListener("stop", () => {
          const blob = new Blob(chunks, {
            type: activeRecorder.mimeType || "audio/webm",
          });
          cleanup();
          resolve(blob);
        }, { once: true });
        activeRecorder.addEventListener("error", () => {
          cleanup();
          reject(new Error("Voice recording failed. Please try again."));
        }, { once: true });
        activeRecorder.stop();
      });
    },
    dispose() {
      if (recorder?.state === "recording") recorder.stop();
      cleanup();
    },
  };
}
