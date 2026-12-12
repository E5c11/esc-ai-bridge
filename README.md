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

## License

Apache 2.0. See [LICENSE](LICENSE).
