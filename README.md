# esc-ai-bridge

Approve or deny what your escape-ai machine wants to do, from your phone.

When an escape-ai run reaches something you haven't approved (for example, a repository whose commands changed),
it parks that job and sends you a notification. You open this app, read exactly what changed, and approve or
deny it with your phone's passkey (fingerprint or face). Your machine checks that signature itself before
anything runs.

- **Can't read your data.** Requests are encrypted on your machine with a key only your machine and phone hold.
  The server stores scrambled data.
- **Can't approve for you.** An approval counts only with a passkey signature your machine verifies.
- **No tracking.** No analytics, no ads, nothing about you stored beyond your sign-in and paired machines.
- **Open source and self-hostable.** Deployed only from this repository; run your own copy on your own Firebase
  project if you prefer.

The full design is in [PROTOCOL.md](PROTOCOL.md).

## Stack

A static [Next.js](https://nextjs.org) site (`output: "export"`) on Firebase Hosting, with Firebase
Authentication and Firestore as a relay. No server code.

## Install and notifications

The site is an installable web app: on Android choose **Install app**, on iPhone **Share → Add to Home Screen**
(iPhone delivers notifications only to a site opened from the Home Screen). Then open **Machines → Enable
notifications**. This subscribes the phone with its own VAPID key and rewrites this phone's sealed record on every
paired machine, so each machine can send it a Web Push. Pushes carry no payload: the service worker
(`public/sw.js`) always shows the same "escape-ai is waiting for your approval" and opens the request list on tap.

## Security headers

`firebase.json` sends a Content-Security-Policy that allows only this site, Firebase (Auth, Firestore) and Google
sign-in (`apis.google.com`, the auth domain's iframe), plus the usual hardening headers. A Next.js static export
can't avoid inline scripts, so `npm run build` runs `scripts/csp.mjs`, which adds a `script-src` policy to each page
listing the SHA-256 hashes of exactly that page's inline scripts; the build fails on inline styles or event
handlers. Deploy with `firebase deploy`, which runs `npm run build` first.

Self-hosters: change `frame-src` in `firebase.json` to your own `authDomain` (a test checks that they match).

## License

Apache 2.0. See [LICENSE](LICENSE).
