# bridge-firestore-rules

**Work type:** feature

## Objective

Add the Firestore security rules exactly as the 'Firestore access rules' section of PROTOCOL.md specifies (firestore.rules, firestore.indexes.json, firebase.json firestore and emulator config) with emulator-backed tests using @firebase/rules-unit-testing run by a new npm script test:rules via firebase-tools emulators:exec.

## Components

- `esc-ai-bridge`

## Referenced architecture documents

- `PLAT-WEB-NEXT`

## Scope boundary

No server code, Cloud Functions, API routes, Server Actions or middleware (static export only). No analytics, tracking or third-party scripts beyond the Firebase SDK and Google sign-in. Never render request content as HTML. Never weaken or reinterpret PROTOCOL.md; if it is ambiguous, stop and report instead of guessing. Do not deploy and do not touch any Firebase project. No web UI changes. firebase-tools and @firebase/rules-unit-testing are devDependencies only.

## Completion conditions

- Every allow and deny case listed in PROTOCOL.md's 'Firestore access rules' section has a test, including: a machine can't create requests before its machine document exists, can't write an answer, can't read another machine; a non-owner can't read or answer; an answer can't be written twice or alongside other field changes; anonymous users can't create machine or phone documents; expiresAt more than 24h ahead is rejected
- npm run test:rules passes against the Firestore emulator
- the default npm run test does not need the emulator
- npm run typecheck, npm run lint, npm run test and npm run build pass
