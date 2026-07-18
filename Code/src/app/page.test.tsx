// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const chat = vi.hoisted(() => ({
  messages: [] as Array<{ id: string; role: string; content: string }>,
  isLoading: false,
  error: null as Error | null,
  sendMessage: vi.fn(),
  stop: vi.fn(),
}));
const agentConstructor = vi.hoisted(() => vi.fn());
const voice = vi.hoisted(() => ({
  start: vi.fn(),
  stop: vi.fn(),
  dispose: vi.fn(),
  transcribe: vi.fn(),
}));

vi.mock("@zaby-ai/aiui-react", () => ({
  useAgentChat: () => chat,
}));

vi.mock("./direct-zaby-runtime-agent", () => ({
  DirectZabyRuntimeAgent: class {
    constructor(config: unknown) {
      agentConstructor(config);
    }
  },
}));

vi.mock("./audio-recorder", () => ({
  createAudioRecorder: () => voice,
  getMicrophoneErrorMessage: (error: unknown) =>
    error instanceof Error ? error.message : "Voice dictation failed.",
}));

vi.mock("./speech-transcription", () => ({
  transcribeAudio: voice.transcribe,
}));

import { AiuiTestClient } from "./aiui-test-client";

const agentsPayload = {
  agents: [
    {
      agentId: "agent-1",
      deploymentId: "11111111-1111-4111-8111-111111111111",
      name: "Support Assistant",
      description: "Answers support questions",
      runtimeUrl: "https://support-runtime.example.test",
    },
    {
      agentId: "agent-2",
      deploymentId: "22222222-2222-4222-8222-222222222222",
      name: "Writer",
      runtimeUrl: "https://writer-runtime.example.test",
    },
  ],
};

const externalAppsPayload = {
  externalApps: [
    { id: "app-1", name: "Help Center", slug: "help-center" },
    { id: "app-2", name: "Website", slug: "website" },
  ],
};

const runtimePoliciesPayload = {
  runtimePolicies: [
    {
      id: "66666666-6666-4666-8666-666666666666",
      name: "Support policy",
      externalAppId: "app-1",
      deploymentId: "11111111-1111-4111-8111-111111111111",
      tokenTtlSeconds: 600,
      maxUsesPerToken: 20,
      maxConcurrentRuns: 3,
      autoRotateEnabled: true,
      rotateBeforeExpirySeconds: 60,
      periodTokenLimit: null,
      dailyTokenLimit: null,
      rollingFiveHourTokenLimit: null,
    },
    {
      id: "77777777-7777-4777-8777-777777777777",
      name: "Global policy",
      externalAppId: null,
      deploymentId: null,
      tokenTtlSeconds: 3600,
      maxUsesPerToken: 100,
      maxConcurrentRuns: 5,
      autoRotateEnabled: true,
      rotateBeforeExpirySeconds: 120,
      periodTokenLimit: null,
      dailyTokenLimit: null,
      rollingFiveHourTokenLimit: null,
    },
  ],
};

function discoveryResponse(input: string | URL | Request) {
  const url = String(input);
  return Promise.resolve(
    Response.json(
      url.includes("external-apps")
        ? externalAppsPayload
        : url.includes("runtime-policies")
          ? runtimePoliciesPayload
          : agentsPayload,
    ),
  );
}

describe("AiuiTestClient", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(discoveryResponse));
    vi.stubGlobal("crypto", {
      randomUUID: vi
        .fn()
        .mockReturnValueOnce("33333333-3333-4333-8333-333333333333")
        .mockReturnValueOnce("44444444-4444-4444-8444-444444444444")
        .mockReturnValueOnce("55555555-5555-4555-8555-555555555555")
        .mockReturnValueOnce("66666666-6666-4666-8666-666666666666")
        .mockReturnValueOnce("77777777-7777-4777-8777-777777777777"),
    });
    agentConstructor.mockClear();
    chat.sendMessage.mockClear();
    chat.stop.mockClear();
    chat.error = null;
    chat.isLoading = false;
    voice.start.mockReset().mockResolvedValue(undefined);
    voice.stop.mockReset().mockResolvedValue(new Blob(["voice"]));
    voice.dispose.mockReset();
    voice.transcribe.mockReset().mockResolvedValue("dictated question");
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("loads external apps and agents and explains the security boundary", async () => {
    render(<AiuiTestClient />);

    expect(screen.getByText("Loading available agents…")).toBeInTheDocument();
    expect(await screen.findByText("Support Assistant")).toBeInTheDocument();
    expect(screen.getByText("Help Center")).toBeInTheDocument();
    expect(
      screen.getByText(/server keeps the Zaby API key private/i),
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/zaby/agents", {
      cache: "no-store",
    });
    expect(fetch).toHaveBeenCalledWith("/api/zaby/external-apps", {
      cache: "no-store",
    });
    expect(fetch).toHaveBeenCalledWith("/api/zaby/runtime-policies", {
      cache: "no-store",
    });
  });

  it("requires a name and agent before opening chat", async () => {
    render(<AiuiTestClient />);
    await screen.findByText("Support Assistant");

    fireEvent.click(screen.getByRole("button", { name: "Start chatting" }));
    expect(
      screen.getByText(
        "Enter your name, choose an external app, an agent and a runtime policy.",
      ),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Your name"), {
      target: { value: "Ada" },
    });
    fireEvent.click(screen.getByLabelText("Help Center"));
    fireEvent.click(screen.getByLabelText("Support Assistant"));
    fireEvent.click(screen.getByLabelText("Support policy"));
    fireEvent.click(screen.getByRole("button", { name: "Start chatting" }));

    expect(
      await screen.findByText("Chat with Support Assistant"),
    ).toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(agentConstructor).toHaveBeenCalledWith(
      expect.objectContaining({
        baseUrl: "https://support-runtime.example.test",
        threadId: "55555555-5555-4555-8555-555555555555",
        runtimeToken: expect.any(Function),
      }),
    );
  });

  it("shows discovery failures and retries", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { error: { message: "Unable to load available Zaby agents." } },
          { status: 502 },
        ),
      )
      .mockResolvedValueOnce(Response.json(externalAppsPayload))
      .mockResolvedValueOnce(Response.json(runtimePoliciesPayload))
      .mockResolvedValueOnce(Response.json(agentsPayload));
    vi.stubGlobal("fetch", request);
    render(<AiuiTestClient />);

    expect(
      await screen.findByText("Unable to load available Zaby agents."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Support Assistant")).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("sends a message and can return to agent selection", async () => {
    render(<AiuiTestClient />);
    await screen.findByText("Support Assistant");
    fireEvent.change(screen.getByLabelText("Your name"), {
      target: { value: "Ada" },
    });
    fireEvent.click(screen.getByLabelText("Help Center"));
    fireEvent.click(screen.getByLabelText("Support Assistant"));
    fireEvent.click(screen.getByLabelText("Support policy"));
    fireEvent.click(screen.getByRole("button", { name: "Start chatting" }));

    fireEvent.change(
      screen.getByPlaceholderText("Message Support Assistant…"),
      { target: { value: "Hello" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(chat.sendMessage).toHaveBeenCalledWith("Hello"));

    fireEvent.click(screen.getByRole("button", { name: "Change agent" }));
    expect(
      screen.getByRole("button", { name: "Start chatting" }),
    ).toBeInTheDocument();
  });

  it("records speech into the editable draft without sending it", async () => {
    render(<AiuiTestClient />);
    await screen.findByText("Support Assistant");
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByLabelText("Help Center"));
    fireEvent.click(screen.getByLabelText("Support Assistant"));
    fireEvent.click(screen.getByLabelText("Support policy"));
    fireEvent.click(screen.getByRole("button", { name: "Start chatting" }));

    const textbox = screen.getByPlaceholderText("Message Support Assistant…");
    fireEvent.change(textbox, { target: { value: "Please" } });
    fireEvent.click(screen.getByRole("button", { name: "Start voice recording" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Recording");
    fireEvent.click(screen.getByRole("button", { name: "Stop voice recording" }));

    await waitFor(() => expect(textbox).toHaveValue("Please dictated question"));
    expect(voice.transcribe).toHaveBeenCalledWith(expect.any(Blob));
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });

  it("retains the draft when transcription fails", async () => {
    voice.transcribe.mockRejectedValueOnce(new Error("Unable to transcribe the recording."));
    render(<AiuiTestClient />);
    await screen.findByText("Support Assistant");
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByLabelText("Help Center"));
    fireEvent.click(screen.getByLabelText("Support Assistant"));
    fireEvent.click(screen.getByLabelText("Support policy"));
    fireEvent.click(screen.getByRole("button", { name: "Start chatting" }));
    const textbox = screen.getByPlaceholderText("Message Support Assistant…");
    fireEvent.change(textbox, { target: { value: "Keep this" } });
    fireEvent.click(screen.getByRole("button", { name: "Start voice recording" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stop voice recording" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Unable to transcribe");
    expect(textbox).toHaveValue("Keep this");
  });

  it("reconnects an unauthorized runtime without replaying the message", async () => {
    chat.error = Object.assign(new Error("Runtime token expired"), {
      status: 401,
    });
    render(<AiuiTestClient />);
    await screen.findByText("Support Assistant");
    fireEvent.change(screen.getByLabelText("Your name"), {
      target: { value: "Ada" },
    });
    fireEvent.click(screen.getByLabelText("Help Center"));
    fireEvent.click(screen.getByLabelText("Support Assistant"));
    fireEvent.click(screen.getByLabelText("Support policy"));
    fireEvent.click(screen.getByRole("button", { name: "Start chatting" }));

    fireEvent.click(await screen.findByRole("button", { name: "Reconnect" }));

    expect(agentConstructor).toHaveBeenLastCalledWith(
      expect.objectContaining({
        threadId: "77777777-7777-4777-8777-777777777777",
      }),
    );
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });

  it("returns to selection when the agent is not enabled for the external app", async () => {
    chat.error = Object.assign(
      new Error(
        "The selected agent is not enabled for this external app. Choose another agent.",
      ),
      { status: 403 },
    );
    render(<AiuiTestClient />);
    await screen.findByText("Support Assistant");
    fireEvent.change(screen.getByLabelText("Your name"), {
      target: { value: "Ada" },
    });
    fireEvent.click(screen.getByLabelText("Help Center"));
    fireEvent.click(screen.getByLabelText("Support Assistant"));
    fireEvent.click(screen.getByLabelText("Support policy"));
    fireEvent.click(screen.getByRole("button", { name: "Start chatting" }));

    fireEvent.click(
      await screen.findByRole("button", { name: "Change selection" }),
    );

    expect(
      screen.getByRole("button", { name: "Start chatting" }),
    ).toBeInTheDocument();
  });
});
