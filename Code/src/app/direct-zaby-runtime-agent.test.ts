import { firstValueFrom, toArray } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import { DirectZabyRuntimeAgent } from "./direct-zaby-runtime-agent";

describe("DirectZabyRuntimeAgent", () => {
  it("posts a string input with a fresh runtime token and decodes the SSE response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        'data: {"type":"RUN_STARTED","threadId":"thread-1","runId":"run-1"}\n\n' +
          'data: {"type":"RUN_FINISHED","threadId":"thread-1","runId":"run-1","result":null}\n\n',
        { headers: { "content-type": "text/event-stream" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const tokenProvider = vi.fn().mockResolvedValue("runtime-token");
    const agent = new DirectZabyRuntimeAgent({
      baseUrl: "https://runtime.example.test/",
      runtimeToken: tokenProvider,
      threadId: "thread-1",
    });

    const events = await firstValueFrom(
      agent
        .run({
          threadId: "thread-1",
          runId: "run-1",
          messages: [{ id: "message-1", role: "user", content: "hello" }],
          state: {},
          tools: [],
          context: [],
        })
        .pipe(toArray()),
    );

    expect(tokenProvider).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://runtime.example.test/run/aiui",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer runtime-token",
          Accept: "text/event-stream",
        }),
        body: JSON.stringify({
          threadId: "thread-1",
          input: "hello",
          runId: "run-1",
        }),
      }),
    );
    expect(events.map((event) => event.type)).toEqual([
      "RUN_STARTED",
      "RUN_FINISHED",
    ]);
  });
});
