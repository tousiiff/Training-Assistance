import { errorJson, noStoreJson } from "../../../../lib/zaby/http";
import {
  transcribeZabyAudio,
  ZabyStarterError,
  type ZabySpeechTranscriptionInput,
} from "../../../../lib/zaby/server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const input = await readInput(request);
    if (!input) {
      return errorJson(
        "ZABY_STT_INVALID_INPUT",
        "A valid audio recording is required.",
        400,
      );
    }
    return noStoreJson(await transcribeZabyAudio(input));
  } catch (error) {
    if (error instanceof ZabyStarterError) {
      return errorJson(error.code, error.message, error.status);
    }
    return errorJson(
      "ZABY_STT_FAILED",
      "Unable to transcribe the recording.",
      502,
    );
  }
}

async function readInput(
  request: Request,
): Promise<ZabySpeechTranscriptionInput | null> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    return null;
  }
  if (!isRecord(value) || typeof value.audio !== "string" || !value.audio) {
    return null;
  }
  if (
    value.task !== undefined &&
    value.task !== "transcribe" &&
    value.task !== "translate"
  ) {
    return null;
  }
  if (value.language !== undefined && typeof value.language !== "string") {
    return null;
  }
  if (value.vadFilter !== undefined && typeof value.vadFilter !== "boolean") {
    return null;
  }
  return {
    audio: value.audio,
    ...(value.task ? { task: value.task } : {}),
    ...(value.language ? { language: value.language } : {}),
    ...(typeof value.vadFilter === "boolean"
      ? { vadFilter: value.vadFilter }
      : {}),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
