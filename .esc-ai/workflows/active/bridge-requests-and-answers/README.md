# bridge-requests-and-answers

**Work type:** feature

## Objective

Build the request list, request detail and machines screens from PROTOCOL.md 'Requests' and 'Answers': list open requests across this phone's paired machines, open and validate each with src/lib/protocol, show title, repository and lines as plain monospace text, approve or deny with a passkey assertion over the answer challenge computed from the decrypted bytes, write the answer field, and let the operator unpair a machine (delete its requests, phone records and machine document).

## Components

- `esc-ai-bridge`

## Referenced architecture documents

- `PLAT-WEB-NEXT`

## Scope boundary

No server code, Cloud Functions, API routes, Server Actions or middleware (static export only). No analytics, tracking or third-party scripts beyond the Firebase SDK and Google sign-in. Never render request content as HTML. Never weaken or reinterpret PROTOCOL.md; if it is ambiguous, stop and report instead of guessing. Do not deploy and do not touch any Firebase project. Notifications and the service worker are a later initiative.

## Completion conditions

- A request that fails to open or validate is shown as an error and can't be answered
- The challenge passed to navigator.credentials.get is answerChallenge over the exact decrypted bytes, decision and ids, with a unit test using a fake credential
- The written answer has exactly the PROTOCOL.md fields with answeredAt as server time
- Expired requests aren't answerable
- Unpairing removes the machine's requests, phone records and machine document and the local pairing key
- npm run typecheck, npm run lint, npm run test and npm run build pass
