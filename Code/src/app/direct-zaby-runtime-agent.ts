import {
  EventDecoder,
  resolveRuntimeToken,
  type AIUIEvent,
  type RuntimeTokenProvider,
} from "@zaby-ai/aiui-core";
import {
  AbstractAgent,
  type RunAgentInput,
} from "@zaby-ai/aiui-react";
import { Observable } from "rxjs";

type DirectZabyRuntimeAgentConfig = {
  baseUrl: string;
  runtimeToken: RuntimeTokenProvider;
  threadId: string;
};

export class DirectZabyRuntimeAgent extends AbstractAgent {
  private abortController = new AbortController();

  constructor(private readonly config: DirectZabyRuntimeAgentConfig) {
    super({ threadId: config.threadId });
  }

  run(input: RunAgentInput): Observable<AIUIEvent> {
    return new Observable((subscriber) => {
      this.abortController = new AbortController();
      const controller = this.abortController;

      void this.stream(input, controller.signal, (event) => subscriber.next(event))
        .then(() => subscriber.complete())
        .catch((error: unknown) => {
          if (controller.signal.aborted) {
            subscriber.complete();
            return;
          }
          subscriber.error(error);
        });

      return () => controller.abort();
    });
  }

  override abortRun() {
    this.abortController.abort();
    super.abortRun();
  }

  override clone() {
    return new DirectZabyRuntimeAgent(this.config);
  }

  private async stream(
    input: RunAgentInput,
    signal: AbortSignal,
    emit: (event: AIUIEvent) => void,
  ) {
    const token = await resolveRuntimeToken(this.config.runtimeToken);
    if (!token) throw new Error("Unable to obtain a Zaby runtime token.");

    const response = await fetch(
      `${this.config.baseUrl.replace(/\/$/, "")}/run/aiui`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          threadId: input.threadId,
          input: input.messages.at(-1)?.content ?? "",
          runId: input.runId,
        }),
        signal,
      },
    );

    if (!response.ok) {
      throw new RuntimeResponseError(response.status, await response.text());
    }
    if (!response.body) throw new Error("Zaby runtime returned an empty stream.");

    const reader = response.body.getReader();
    const textDecoder = new TextDecoder();
    const eventDecoder = new EventDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      for (const event of eventDecoder.decode(
        textDecoder.decode(value, { stream: true }),
      )) {
        emit(event);
      }
    }
    for (const event of eventDecoder.decode(textDecoder.decode())) emit(event);
  }
}

class RuntimeResponseError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(detail || `Zaby runtime request failed with HTTP ${status}.`);
    this.name = "RuntimeResponseError";
  }
}
