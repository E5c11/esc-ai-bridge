# bridge-protocol-core

**Work type:** feature

## Objective

Implement the PROTOCOL.md v1 cryptography as a pure, tested TypeScript module in src/lib/protocol: base64url (no padding), AES-256-GCM seal/open with the exact additional-data strings for phone and request records, the answer challenge, the pairing check code, the pairing-URL fragment parser and request-payload validation, plus cross-language test vectors in protocol/vectors.json that the Python machine side will verify against.

## Components

- `esc-ai-bridge`

## Referenced architecture documents

- `PLAT-WEB-NEXT`

## Scope boundary

No server code, Cloud Functions, API routes, Server Actions or middleware (static export only). No analytics, tracking or third-party scripts beyond the Firebase SDK and Google sign-in. Never render request content as HTML. Never weaken or reinterpret PROTOCOL.md; if it is ambiguous, stop and report instead of guessing. Do not deploy and do not touch any Firebase project. No UI, no Firebase, no IndexedDB, no passkey calls: only pure functions over Web Crypto (globalThis.crypto.subtle), usable in the browser and in vitest on Node 22.

## Completion conditions

- src/lib/protocol exports b64u encode/decode, seal/open, phoneAad/requestAad, answerChallenge, checkCode, parsePairingFragment and validateRequestPayload exactly as PROTOCOL.md defines them
- open() rejects tampered ciphertext, a wrong key and a wrong additional-data string, with tests for each
- validateRequestPayload rejects a payload whose request or machine id differs from the document ids, an unknown version, and an expired payload, with tests
- protocol/vectors.json holds fixed-input vectors (key, iv, aad, plaintext, sealed output; challenge inputs and output; check-code input and output) and a vitest test proves the module reproduces every vector
- npm run typecheck, npm run lint, npm run test and npm run build pass
