# esc-ai-bridge protocol, version 1

esc-ai-bridge lets the operator of an [escape-ai](https://github.com/E5c11) machine approve or deny what a run
wants to do (first: running a repository's changed commands) from their phone, instead of at the machine.

This document is the contract between the three parts: the **phone** (this repository's static web app), the
**relay** (a Firebase project: Authentication + Firestore + Hosting) and the **machine** (escape-ai). Any change to
it is a protocol version change.

## Guarantees

1. **The relay can't read requests.** Everything the operator reviews is encrypted on the machine with a key only
   the machine and the phone hold. Firestore stores scrambled data, an id and timestamps.
2. **The relay can't approve.** An answer counts only if it carries a passkey signature that the machine
   verifies itself, against a public key it received from the phone through the encrypted channel.
3. **What is signed is what was shown.** The phone computes the signed challenge from the decrypted request it
   displays. The machine computes it from its own copy. A swapped or altered request fails verification.
4. **No model in the approval path.** Neither side asks a model anything; approval is a human, a passkey and
   plain code.
5. **No tracking.** No analytics, no third-party scripts beyond Firebase/Google sign-in, nothing stored about the
   operator except their sign-in identity, their paired machines' ids and names, and encrypted records.

What it does **not** protect against: a compromised phone, a compromised deployment of this site (which is why
it is open source, deployed only from this repository, and self-hostable), or malware running as the operator on
the machine (escape-ai's sandbox keeps agents away from the machine's bridge state).

## Parties and identities

| Party | Signs in as | Holds |
|---|---|---|
| Phone | Google account (`uid`) | per machine: the pairing key `K`; once per phone: a passkey, a VAPID key pair |
| Machine | Firebase **anonymous** account (`machineUid`) | `K`; for each paired phone: its passkey public key, VAPID key pair, push subscription |
| Relay | — | the documents below |

## Encoding

- Binary values are **base64url without padding** ("b64u").
- Text is UTF-8. `sha256hex(x)` is lowercase hex.
- **Sealing** (`seal(K, aad, plaintext)`): AES-256-GCM, random 12-byte IV, 128-bit tag.
  Output `b64u(iv || ciphertext || tag)`. The additional data `aad` is the UTF-8 string given per record below;
  it binds a record to its place, so ciphertexts can't be moved between documents.

## Pairing

1. The machine runs `escape-ai bridge pair`. It signs in anonymously (Firebase Auth REST), generates `K`
   (32 random bytes) and shows a QR code for:

   ```
   https://<site>/pair#m=<machineUid>&k=<b64u K>&n=<url-encoded machine name>
   ```

   Everything is in the URL **fragment**, which browsers never send to a server. The machine also prints the
   **check code**: the first 6 decimal digits of `int(sha256hex(K)[0:8], 16) mod 1_000_000`, zero-padded.
2. The phone opens the link, signs in with Google, and shows the machine name and the check code. The operator
   continues only if both match the terminal.
3. If this phone has no passkey yet, it creates one (see Passkeys) and a VAPID key pair (ECDSA P-256).
4. The phone writes `machines/{machineUid}` `{owner: uid, name, pairedAt: serverTime}`, then the phone record
   `machines/{machineUid}/phones/{phoneId}` `{sealed, updatedAt: serverTime}` with
   `aad = "esc-ai-bridge/v1\nphone\n{machineUid}\n{phoneId}"` and plaintext JSON:

   ```json
   {"v": 1, "phone": "<phoneId>", "label": "<operator-chosen name>",
    "rpId": "<site host>", "origin": "https://<site host>",
    "credentialId": "<b64u>", "publicKey": "<b64u SPKI DER>", "alg": -7,
    "vapid": {"publicKey": "<b64u raw uncompressed P-256 point>", "privateKey": "<b64u 32-byte scalar d>"},
    "subscription": {"endpoint": "...", "keys": {"p256dh": "...", "auth": "..."}} }
   ```

   `subscription` is `null` until the operator enables notifications; enabling them rewrites the record.
5. The machine polls its phone records, opens each with `K` and keeps the contents in its local state. From
   then on it trusts that passkey for that machine. `phoneId` is 16 random bytes, b64u, chosen by the phone.

The phone stores `K` per machine in IndexedDB as a **non-extractable** AES-GCM `CryptoKey`.

## Passkeys

- Creation: `rp.id` = the site host, `pubKeyCredParams: [{type: "public-key", alg: -7}]` (ES256 only),
  `authenticatorSelection: {residentKey: "preferred", userVerification: "required"}`, `attestation: "none"`.
  The public key is `response.getPublicKey()` (SPKI DER); `getPublicKeyAlgorithm()` must be `-7`.
- Assertion: `allowCredentials` = this phone's credential, `userVerification: "required"`, `rpId` = site host.

## Requests

The machine creates `machines/{machineUid}/requests/{requestId}`
`{sealed, createdAt: serverTime, expiresAt}` with
`aad = "esc-ai-bridge/v1\nrequest\n{machineUid}\n{requestId}"`. `requestId` is 16 random bytes, b64u.
`expiresAt` is at most 24 hours after `createdAt`. Plaintext JSON:

```json
{"v": 1, "request": "<requestId>", "machine": "<machineUid>", "kind": "repository-trust",
 "title": "ampm-backend: commands changed since approval",
 "repository": "ampm-backend", "state": "changed",
 "lines": ["~ gate unit: ./gradlew test -> ./gradlew test --offline", "+ ..."],
 "fingerprint": "<sha256 hex of the command surface shown>",
 "created": "<ISO 8601>", "expires": "<ISO 8601>"}
```

`fingerprint` binds the signed bytes to the exact command surface the machine computed and showed: on a verified
approval the machine records that surface only if the repository still has it. The phone doesn't need to read it;
it is covered by the signature because the challenge hashes the whole plaintext. A phone ignores fields it
doesn't know.

The phone shows a request only after it opened, its `request` and `machine` equal the document's ids, and it has
not expired. It renders `lines` as plain text (never as HTML).

The machine then sends a Web Push **without payload** to each paired phone with a subscription, using that
phone's VAPID key pair (RFC 8292, `TTL` ≤ 86400). The service worker shows a generic notification
("escape-ai is waiting for your approval"); no request content passes through the push service.

## Answers

The phone answers by updating the request document once, adding only the field `answer`:

```json
{"decision": "approve", "phone": "<phoneId>",
 "authenticatorData": "<b64u>", "clientDataJSON": "<b64u>", "signature": "<b64u DER>",
 "answeredAt": "<serverTime>"}
```

`decision` is `approve` or `deny`. The WebAuthn challenge is the 32 bytes

```
SHA-256( UTF-8( "esc-ai-bridge/v1\nanswer\n{machineUid}\n{requestId}\n{decision}\n" + sha256hex(plaintext) ) )
```

where `plaintext` is the exact decrypted bytes of the request (never re-serialised).

The machine accepts an answer only if all hold:

1. `phone` is a phone it paired, and the request is one it created and has not expired;
2. `clientDataJSON` parses with `type == "webauthn.get"`, `challenge` equal to b64u of the challenge computed
   from **its own** plaintext and the given `decision`, and `origin` equal to the phone record's `origin`;
3. `authenticatorData[0:32] == SHA-256(rpId)`, and the flags have **UP** (bit 0) and **UV** (bit 2) set;
4. the ECDSA P-256 / SHA-256 signature verifies over `authenticatorData || SHA-256(clientDataJSON)` with the
   phone's public key;
5. if the stored sign count is non-zero, the new one is greater.

A denial is signed the same way, so nobody but the operator can deny either. After acting on an answer the
machine deletes the request. Anything that fails verification is ignored and reported on the machine.

## Firestore access rules

- `machines/{m}`: read by `m` itself or its `owner`; created only by a Google-signed-in user with
  `owner == auth.uid`, fields exactly `owner, name (≤ 80 chars), pairedAt (== request.time)`; never updated;
  deleted only by the owner (this unpairs the machine).
- `machines/{m}/phones/{p}`: read by `m` or the owner; created, updated and deleted only by the owner (Google);
  fields exactly `sealed (string ≤ 8000 chars), updatedAt (== request.time)`.
- `machines/{m}/requests/{r}`: read by `m` or the owner. Created only by `m`, and only if `machines/{m}`
  exists; fields exactly `sealed (string ≤ 200 000 chars), createdAt (== request.time), expiresAt
  (timestamp, ≤ request.time + 24h)`. Updated only by the owner (Google), only when there is no `answer` yet,
  changing only `answer`, whose fields are exactly those above and `answeredAt == request.time`. Deleted by `m`
  or the owner.
- Everything else is denied. A Firestore TTL policy on `requests.expiresAt` removes stale requests.

## Self-hosting

Any operator can run their own relay: create a Firebase project, enable Google and Anonymous sign-in,
Firestore and Hosting, deploy this repository, and point escape-ai at that project. The protocol doesn't change.
