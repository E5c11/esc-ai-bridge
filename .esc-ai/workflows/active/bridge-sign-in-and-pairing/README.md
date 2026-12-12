# bridge-sign-in-and-pairing

**Work type:** feature

## Objective

Build Google sign-in and the /pair page from PROTOCOL.md 'Pairing' and 'Passkeys': initialise Firebase from the public web config (projectId esc-ai-bridge), read the pairing fragment, show machine name and check code for the operator to compare, create this phone's passkey (ES256 only, userVerification required) and VAPID key pair once and keep them with each machine's pairing key in IndexedDB (pairing key non-extractable), then write the machines/{m} document and the sealed phone record using src/lib/protocol.

## Components

- `esc-ai-bridge`

## Referenced architecture documents

- `PLAT-WEB-NEXT`

## Scope boundary

No server code, Cloud Functions, API routes, Server Actions or middleware (static export only). No analytics, tracking or third-party scripts beyond the Firebase SDK and Google sign-in. Never render request content as HTML. Never weaken or reinterpret PROTOCOL.md; if it is ambiguous, stop and report instead of guessing. Do not deploy and do not touch any Firebase project. Requests, answers, notifications and the service worker are later initiatives. Firebase web config goes in a typed module, not env files.

## Completion conditions

- Opening /pair with a valid fragment while signed out asks for Google sign-in first and keeps the fragment
- The page shows the machine name and check code and pairs only after the operator confirms
- A phone pairing a second machine reuses its passkey and VAPID key pair
- The phone record plaintext matches PROTOCOL.md exactly (credentialId, SPKI publicKey, alg -7, rpId, origin, vapid, subscription null) and is sealed with the phone AAD; unit tests cover building it
- IndexedDB access and Firebase calls sit behind small modules so the page logic is unit-tested with fakes
- npm run typecheck, npm run lint, npm run test and npm run build pass
