# bridge-pwa-and-push

**Work type:** feature

## Objective

Make the site an installable PWA with payload-less Web Push from PROTOCOL.md: web app manifest and icons, a service worker that shows a generic 'escape-ai is waiting for your approval' notification on push and focuses or opens the request list on click, an 'Enable notifications' action that subscribes with this phone's VAPID public key and rewrites every paired machine's sealed phone record with the subscription, and strict security headers (Content-Security-Policy limited to self plus the Firebase and Google sign-in origins, no inline scripts if the static export allows it) in firebase.json hosting.

## Components

- `esc-ai-bridge`

## Referenced architecture documents

- `PLAT-WEB-NEXT`

## Scope boundary

No server code, Cloud Functions, API routes, Server Actions or middleware (static export only). No analytics, tracking or third-party scripts beyond the Firebase SDK and Google sign-in. Never render request content as HTML. Never weaken or reinterpret PROTOCOL.md; if it is ambiguous, stop and report instead of guessing. Do not deploy and do not touch any Firebase project. No push payloads, no Firebase Cloud Messaging.

## Completion conditions

- The service worker never reads or shows request content
- Enabling notifications updates the sealed phone record for every paired machine, with tests using fakes
- On iOS the page explains that notifications need the app added to the home screen
- firebase.json sets Content-Security-Policy, Referrer-Policy no-referrer, X-Content-Type-Options nosniff and Permissions-Policy, and the built site works under them
- npm run typecheck, npm run lint, npm run test and npm run build pass
