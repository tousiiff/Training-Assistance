**Ai Teaching Assistance using Zaby**

A standalone Next.js starter for integrating Zaby agents with external-app discovery, runtime quota policies, short-lived runtime tokens, streamed AIUI chat, and speech-to-text.

The key security boundary is built in: your Zaby API key stays in Next.js server code. The browser receives only a short-lived, deployment-scoped runtime token.

## What this demonstrates

1. List active Zaby external apps, agents, and runtime policies on the server.
2. Let a visitor choose a compatible app, agent deployment, and policy.
3. Revalidate every browser selection before minting a runtime token.
4. Rotate disposable tokens in memory with `@zaby-ai/aiui-core`.
5. Stream agent events into React chat state with `@zaby-ai/aiui-react`.
6. Record microphone audio and transcribe it through a server-side provisioning proxy.

## Requirements

- Bun 1.3 or newer, or a compatible Node.js package workflow.
- A Zaby API key authorized for managed-agent discovery, runtime-token creation, and speech transcription.
- At least one active external app, deployed agent, and compatible runtime quota policy.

## Start locally

```bash
git clone https://github.com/zaby-ai/zaby-aiui-nextjs-starter.git
cd zaby-aiui-nextjs-starter
cp .env.example .env.local
bun install --frozen-lockfile
bun run dev
```

Open [http://localhost:3010](http://localhost:3010).

Configure `.env.local`:

```env
# Server-only credential. Never prefix this with NEXT_PUBLIC_.
ZABY_API_KEY=zaby_pk_your_key_here
ZABY_BASE_URL=https://genapi.zaby.io

# Public runtime origin; this is an endpoint, not a credential.
NEXT_PUBLIC_ZABY_RUNTIME_URL=https://genapi.zaby.io
```

No `.npmrc` is required. The Zaby AIUI packages used here are available from the public npm registry.

## Integration map

- `src/lib/zaby/server.ts` contains API-key-authenticated server requests and sanitized response mapping.
- `src/app/api/zaby/*` exposes same-origin discovery and STT routes without exposing the API key.
- `src/app/api/runtime-token/route.ts` revalidates selections and mints a scoped token.
- `src/app/runtime-token-manager.ts` caches and proactively rotates the token only in memory.
- `src/app/direct-zaby-runtime-agent.ts` connects to the selected deployment and decodes streamed AIUI events.
- `src/app/aiui-test-client.tsx` connects the runtime agent to `useAgentChat`.
- `src/app/audio-recorder.ts` and `speech-transcription.ts` implement editable voice dictation.

## Request flow

```text
Browser -> Next.js discovery routes -> Zaby provisioning API (Zaby API key)
Browser -> Next.js runtime-token route -> short-lived runtime token
Browser -> selected Zaby runtime URL -> streamed AIUI events (runtime token)
Browser -> Next.js STT route -> Zaby provisioning STT (Zaby API key)
```

The chat stream goes directly to the selected agent runtime URL. The provisioning API key is never used for browser-to-runtime requests.

## Security notes

- Keep `ZABY_API_KEY` only in `.env.local` or your hosting provider's encrypted server secrets.
- Never store runtime tokens in local storage, session storage, URLs, logs, or analytics.
- Derive `externalUserId` from your authenticated server session in production. This starter uses a browser UUID because it intentionally has no login system.
- Authorize the selected external app and deployment for the signed-in user before minting in a production application.
- Treat app, deployment, and policy IDs from the browser as untrusted. The included route reloads and checks them server-side.
- Microphone access is limited by `Permissions-Policy` to the same origin.

## Speech-to-text

Press **Mic** to begin recording and **Stop** to transcribe. The transcript is appended to the editable draft and is never submitted automatically. Audio is limited to 25 MiB and sent only to the same-origin Next.js route, which forwards it with the server-only Zaby API key.

Microphone capture requires HTTPS in production, or localhost during development. If access is denied, enable microphone permission for the site in browser settings.

## Commands

```bash
bun run test
bun run check-types
bun run build
bun run dev
```

## Deploy

Deploy as a normal Next.js server application on Vercel or another Node-compatible platform. Configure `ZABY_API_KEY`, `ZABY_BASE_URL`, and `NEXT_PUBLIC_ZABY_RUNTIME_URL` in the platform environment. Do not commit `.env.local`.

Your Content Security Policy must allow connections to the selected agent runtime origins. This starter derives the primary runtime connection origin from `ZABY_BASE_URL`; update `next.config.ts` if your deployments use additional origins.

## Troubleshooting

- **No agents appear:** confirm the API key can read active managed agents and that deployments have a runtime URL.
- **No policies appear:** create or activate a quota policy compatible with the chosen external app and deployment.
- **Runtime token creation fails:** confirm the external app is bound to the deployment and the chosen policy grants quota.
- **Chat returns 401:** reconnect to mint a fresh short-lived token.
- **Microphone button fails:** use HTTPS or localhost and grant browser microphone permission.
- **STT fails:** confirm the API key has STT or broad provisioning scope and the Zaby STT service is configured.

## License

[MIT](LICENSE) © Zaby AI
