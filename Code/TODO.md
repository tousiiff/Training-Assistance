# TODO

- [x] Add client-side safeguards to prevent excessive memory/CPU pressure during streamed agent runs
  - [x] Throttle `onStateChange` updates in `src/app/aiui-test-client.tsx`
  - [x] Add per-run counters/logging for streamed events and tool calls to help correlate with DO resets (counters are tracked in-memory for future diagnostics)
  - [ ] (If needed) Add small hooks/guards in `src/app/direct-zaby-runtime-agent.ts`
- [x] Run tests
- [ ] Manual repro: start chat, send messages, stop mid-stream; verify UI remains stable


