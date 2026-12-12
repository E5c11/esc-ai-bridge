// Emulator-backed tests for firestore.rules (PROTOCOL.md, "Firestore access rules").
// Run with `npm run test:rules`; it starts the Firestore emulator for a demo project.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

type Db = firebase.firestore.Firestore;

const PROJECT_ID = "demo-esc-ai-bridge";
const MACHINE = "machineUid1";
const OTHER_MACHINE = "machineUid2";
const OWNER = "ownerUid";
const STRANGER = "strangerUid";
const PHONE = "phoneId1";
const REQUEST = "requestId1";

const { serverTimestamp, delete: deleteField } = firebase.firestore.FieldValue;
const { Timestamp } = firebase.firestore;

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8") },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

// --- identities ---------------------------------------------------------------------------------

function google(uid: string): Db {
  return env.authenticatedContext(uid, { firebase: { sign_in_provider: "google.com" } }).firestore();
}

function anonymous(uid: string): Db {
  return env.authenticatedContext(uid, { firebase: { sign_in_provider: "anonymous" } }).firestore();
}

function machine(uid = MACHINE): Db {
  return anonymous(uid);
}

function unauthenticated(): Db {
  return env.unauthenticatedContext().firestore();
}

// --- paths and documents ------------------------------------------------------------------------

const machinePath = (m = MACHINE) => `machines/${m}`;
const phonePath = (m = MACHINE, p = PHONE) => `machines/${m}/phones/${p}`;
const requestPath = (m = MACHINE, r = REQUEST) => `machines/${m}/requests/${r}`;

const hoursFromNow = (h: number) => Timestamp.fromMillis(Date.now() + h * 3600 * 1000);

const machineDoc = (overrides: Record<string, unknown> = {}) => ({
  owner: OWNER,
  name: "workstation",
  pairedAt: serverTimestamp(),
  ...overrides,
});

const phoneDoc = (overrides: Record<string, unknown> = {}) => ({
  sealed: "c2VhbGVk",
  updatedAt: serverTimestamp(),
  ...overrides,
});

const requestDoc = (overrides: Record<string, unknown> = {}) => ({
  sealed: "c2VhbGVk",
  createdAt: serverTimestamp(),
  expiresAt: hoursFromNow(1),
  ...overrides,
});

const answer = (overrides: Record<string, unknown> = {}) => ({
  decision: "approve",
  phone: PHONE,
  authenticatorData: "YXV0aERhdGE",
  clientDataJSON: "Y2xpZW50RGF0YQ",
  signature: "c2lnbmF0dXJl",
  answeredAt: serverTimestamp(),
  ...overrides,
});

// --- seeding (rules disabled) -------------------------------------------------------------------

async function seed(path: string, data: Record<string, unknown>): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx: RulesTestContext) => {
    await ctx.firestore().doc(path).set(data);
  });
}

async function seedMachine(m = MACHINE, owner = OWNER): Promise<void> {
  await seed(machinePath(m), { owner, name: "workstation", pairedAt: Timestamp.now() });
}

async function seedPhone(m = MACHINE): Promise<void> {
  await seed(phonePath(m), { sealed: "c2VhbGVk", updatedAt: Timestamp.now() });
}

async function seedRequest(m = MACHINE, extra: Record<string, unknown> = {}): Promise<void> {
  await seed(requestPath(m), {
    sealed: "c2VhbGVk",
    createdAt: Timestamp.now(),
    expiresAt: hoursFromNow(1),
    ...extra,
  });
}

// --- machines/{m} -------------------------------------------------------------------------------

describe("machines/{m}", () => {
  describe("read", () => {
    beforeEach(() => seedMachine());

    it("is allowed for the machine itself", async () => {
      await assertSucceeds(machine().doc(machinePath()).get());
    });

    it("is allowed for the owner", async () => {
      await assertSucceeds(google(OWNER).doc(machinePath()).get());
    });

    it("is allowed for the owner listing their machines", async () => {
      await assertSucceeds(google(OWNER).collection("machines").where("owner", "==", OWNER).get());
    });

    it("is denied to another machine", async () => {
      await assertFails(machine(OTHER_MACHINE).doc(machinePath()).get());
    });

    it("is denied to a non-owner", async () => {
      await assertFails(google(STRANGER).doc(machinePath()).get());
    });

    it("is denied to a non-owner listing all machines", async () => {
      await assertFails(google(STRANGER).collection("machines").get());
    });

    it("is denied when unauthenticated", async () => {
      await assertFails(unauthenticated().doc(machinePath()).get());
    });
  });

  describe("create", () => {
    it("is allowed for a Google user owning it with exactly owner, name, pairedAt", async () => {
      await assertSucceeds(google(OWNER).doc(machinePath()).set(machineDoc()));
    });

    it("allows a name of exactly 80 characters", async () => {
      await assertSucceeds(google(OWNER).doc(machinePath()).set(machineDoc({ name: "n".repeat(80) })));
    });

    it("is denied to an anonymous user", async () => {
      await assertFails(anonymous(OWNER).doc(machinePath()).set(machineDoc()));
    });

    it("is denied to the machine itself", async () => {
      await assertFails(machine().doc(machinePath()).set(machineDoc({ owner: MACHINE })));
    });

    it("is denied when unauthenticated", async () => {
      await assertFails(unauthenticated().doc(machinePath()).set(machineDoc()));
    });

    it("is denied when owner is not the caller", async () => {
      await assertFails(google(STRANGER).doc(machinePath()).set(machineDoc()));
    });

    it("is denied with a name longer than 80 characters", async () => {
      await assertFails(google(OWNER).doc(machinePath()).set(machineDoc({ name: "n".repeat(81) })));
    });

    it("is denied with a non-string name", async () => {
      await assertFails(google(OWNER).doc(machinePath()).set(machineDoc({ name: 42 })));
    });

    it("is denied when pairedAt is not the request time", async () => {
      await assertFails(google(OWNER).doc(machinePath()).set(machineDoc({ pairedAt: Timestamp.now() })));
    });

    it("is denied with an extra field", async () => {
      await assertFails(google(OWNER).doc(machinePath()).set(machineDoc({ extra: true })));
    });

    it("is denied with a missing field", async () => {
      const { owner, pairedAt } = machineDoc();
      await assertFails(google(OWNER).doc(machinePath()).set({ owner, pairedAt }));
    });

    it("is denied over an existing machine owned by someone else", async () => {
      await seedMachine(MACHINE, STRANGER);
      await assertFails(google(OWNER).doc(machinePath()).set(machineDoc()));
    });
  });

  describe("update", () => {
    beforeEach(() => seedMachine());

    it("is denied to the owner", async () => {
      await assertFails(google(OWNER).doc(machinePath()).update({ name: "renamed" }));
    });

    it("is denied to the owner rewriting the whole document", async () => {
      await assertFails(google(OWNER).doc(machinePath()).set(machineDoc({ name: "renamed" })));
    });

    it("is denied to the machine", async () => {
      await assertFails(machine().doc(machinePath()).update({ name: "renamed" }));
    });
  });

  describe("delete", () => {
    beforeEach(() => seedMachine());

    it("is allowed for the owner", async () => {
      await assertSucceeds(google(OWNER).doc(machinePath()).delete());
    });

    it("is denied to the machine", async () => {
      await assertFails(machine().doc(machinePath()).delete());
    });

    it("is denied to a non-owner", async () => {
      await assertFails(google(STRANGER).doc(machinePath()).delete());
    });
  });
});

// --- machines/{m}/phones/{p} --------------------------------------------------------------------

describe("machines/{m}/phones/{p}", () => {
  beforeEach(() => seedMachine());

  describe("read", () => {
    beforeEach(() => seedPhone());

    it("is allowed for the machine", async () => {
      await assertSucceeds(machine().doc(phonePath()).get());
      await assertSucceeds(machine().collection(`${machinePath()}/phones`).get());
    });

    it("is allowed for the owner", async () => {
      await assertSucceeds(google(OWNER).doc(phonePath()).get());
      await assertSucceeds(google(OWNER).collection(`${machinePath()}/phones`).get());
    });

    it("is denied to another machine", async () => {
      await assertFails(machine(OTHER_MACHINE).doc(phonePath()).get());
    });

    it("is denied to a non-owner", async () => {
      await assertFails(google(STRANGER).doc(phonePath()).get());
      await assertFails(google(STRANGER).collection(`${machinePath()}/phones`).get());
    });

    it("is denied when unauthenticated", async () => {
      await assertFails(unauthenticated().doc(phonePath()).get());
    });
  });

  describe("create", () => {
    it("is allowed for the owner with exactly sealed and updatedAt", async () => {
      await assertSucceeds(google(OWNER).doc(phonePath()).set(phoneDoc()));
    });

    it("allows sealed of exactly 8000 characters", async () => {
      await assertSucceeds(google(OWNER).doc(phonePath()).set(phoneDoc({ sealed: "a".repeat(8000) })));
    });

    it("is denied to the owner uid signed in anonymously", async () => {
      await assertFails(anonymous(OWNER).doc(phonePath()).set(phoneDoc()));
    });

    it("is denied to the machine", async () => {
      await assertFails(machine().doc(phonePath()).set(phoneDoc()));
    });

    it("is denied to a non-owner", async () => {
      await assertFails(google(STRANGER).doc(phonePath()).set(phoneDoc()));
    });

    it("is denied when the machine document does not exist", async () => {
      await assertFails(google(OWNER).doc(phonePath(OTHER_MACHINE)).set(phoneDoc()));
    });

    it("is denied with sealed longer than 8000 characters", async () => {
      await assertFails(google(OWNER).doc(phonePath()).set(phoneDoc({ sealed: "a".repeat(8001) })));
    });

    it("is denied with a non-string sealed", async () => {
      await assertFails(google(OWNER).doc(phonePath()).set(phoneDoc({ sealed: 1 })));
    });

    it("is denied when updatedAt is not the request time", async () => {
      await assertFails(google(OWNER).doc(phonePath()).set(phoneDoc({ updatedAt: Timestamp.now() })));
    });

    it("is denied with an extra field", async () => {
      await assertFails(google(OWNER).doc(phonePath()).set(phoneDoc({ label: "phone" })));
    });

    it("is denied with a missing field", async () => {
      await assertFails(google(OWNER).doc(phonePath()).set({ sealed: "c2VhbGVk" }));
    });
  });

  describe("update", () => {
    beforeEach(() => seedPhone());

    it("is allowed for the owner rewriting the record", async () => {
      await assertSucceeds(google(OWNER).doc(phonePath()).set(phoneDoc({ sealed: "bmV3" })));
    });

    it("is denied to the owner uid signed in anonymously", async () => {
      await assertFails(anonymous(OWNER).doc(phonePath()).set(phoneDoc({ sealed: "bmV3" })));
    });

    it("is denied to the machine", async () => {
      await assertFails(machine().doc(phonePath()).set(phoneDoc({ sealed: "bmV3" })));
    });

    it("is denied to a non-owner", async () => {
      await assertFails(google(STRANGER).doc(phonePath()).set(phoneDoc({ sealed: "bmV3" })));
    });

    it("is denied when updatedAt is not refreshed to the request time", async () => {
      await assertFails(google(OWNER).doc(phonePath()).update({ sealed: "bmV3" }));
    });

    it("is denied with sealed longer than 8000 characters", async () => {
      await assertFails(google(OWNER).doc(phonePath()).set(phoneDoc({ sealed: "a".repeat(8001) })));
    });

    it("is denied with an extra field", async () => {
      await assertFails(google(OWNER).doc(phonePath()).update({ updatedAt: serverTimestamp(), extra: 1 }));
    });
  });

  describe("delete", () => {
    beforeEach(() => seedPhone());

    it("is allowed for the owner", async () => {
      await assertSucceeds(google(OWNER).doc(phonePath()).delete());
    });

    it("is denied to the owner uid signed in anonymously", async () => {
      await assertFails(anonymous(OWNER).doc(phonePath()).delete());
    });

    it("is denied to the machine", async () => {
      await assertFails(machine().doc(phonePath()).delete());
    });

    it("is denied to a non-owner", async () => {
      await assertFails(google(STRANGER).doc(phonePath()).delete());
    });
  });
});

// --- machines/{m}/requests/{r} ------------------------------------------------------------------

describe("machines/{m}/requests/{r}", () => {
  describe("read", () => {
    beforeEach(async () => {
      await seedMachine();
      await seedRequest();
    });

    it("is allowed for the machine", async () => {
      await assertSucceeds(machine().doc(requestPath()).get());
      await assertSucceeds(machine().collection(`${machinePath()}/requests`).get());
    });

    it("is allowed for the owner", async () => {
      await assertSucceeds(google(OWNER).doc(requestPath()).get());
      await assertSucceeds(google(OWNER).collection(`${machinePath()}/requests`).get());
    });

    it("is denied to another machine", async () => {
      await assertFails(machine(OTHER_MACHINE).doc(requestPath()).get());
      await assertFails(machine(OTHER_MACHINE).collection(`${machinePath()}/requests`).get());
    });

    it("is denied to a non-owner", async () => {
      await assertFails(google(STRANGER).doc(requestPath()).get());
      await assertFails(google(STRANGER).collection(`${machinePath()}/requests`).get());
    });

    it("is denied when unauthenticated", async () => {
      await assertFails(unauthenticated().doc(requestPath()).get());
    });
  });

  describe("create", () => {
    it("is denied to the machine before its machine document exists", async () => {
      await assertFails(machine().doc(requestPath()).set(requestDoc()));
    });

    describe("with the machine document present", () => {
      beforeEach(() => seedMachine());

      it("is allowed for the machine with exactly sealed, createdAt, expiresAt", async () => {
        await assertSucceeds(machine().doc(requestPath()).set(requestDoc()));
      });

      it("allows expiresAt just under 24 hours ahead", async () => {
        await assertSucceeds(machine().doc(requestPath()).set(requestDoc({ expiresAt: hoursFromNow(23.9) })));
      });

      it("allows sealed of exactly 200 000 characters", async () => {
        await assertSucceeds(machine().doc(requestPath()).set(requestDoc({ sealed: "a".repeat(200000) })));
      });

      it("is denied with expiresAt more than 24 hours ahead", async () => {
        await assertFails(machine().doc(requestPath()).set(requestDoc({ expiresAt: hoursFromNow(24.1) })));
      });

      it("is denied with a non-timestamp expiresAt", async () => {
        await assertFails(
          machine().doc(requestPath()).set(requestDoc({ expiresAt: new Date().toISOString() })),
        );
      });

      it("is denied with sealed longer than 200 000 characters", async () => {
        await assertFails(machine().doc(requestPath()).set(requestDoc({ sealed: "a".repeat(200001) })));
      });

      it("is denied with a non-string sealed", async () => {
        await assertFails(machine().doc(requestPath()).set(requestDoc({ sealed: 1 })));
      });

      it("is denied when createdAt is not the request time", async () => {
        await assertFails(machine().doc(requestPath()).set(requestDoc({ createdAt: Timestamp.now() })));
      });

      it("is denied with an extra field", async () => {
        await assertFails(machine().doc(requestPath()).set(requestDoc({ title: "plain" })));
      });

      it("is denied with an answer already present", async () => {
        await assertFails(machine().doc(requestPath()).set(requestDoc({ answer: answer() })));
      });

      it("is denied with a missing field", async () => {
        await assertFails(machine().doc(requestPath()).set({ sealed: "c2VhbGVk", createdAt: serverTimestamp() }));
      });

      it("is denied to another machine", async () => {
        await assertFails(machine(OTHER_MACHINE).doc(requestPath()).set(requestDoc()));
      });

      it("is denied to the owner", async () => {
        await assertFails(google(OWNER).doc(requestPath()).set(requestDoc()));
      });

      it("is denied when unauthenticated", async () => {
        await assertFails(unauthenticated().doc(requestPath()).set(requestDoc()));
      });
    });
  });

  describe("update (answer)", () => {
    beforeEach(async () => {
      await seedMachine();
      await seedRequest();
    });

    it("is allowed for the owner adding only a well-formed approve answer", async () => {
      await assertSucceeds(google(OWNER).doc(requestPath()).update({ answer: answer() }));
    });

    it("is allowed for the owner adding a deny answer", async () => {
      await assertSucceeds(google(OWNER).doc(requestPath()).update({ answer: answer({ decision: "deny" }) }));
    });

    it("is denied the second time (an answer can't be written twice)", async () => {
      await assertSucceeds(google(OWNER).doc(requestPath()).update({ answer: answer() }));
      await assertFails(google(OWNER).doc(requestPath()).update({ answer: answer({ decision: "deny" }) }));
    });

    it("is denied removing an existing answer", async () => {
      await seedRequest(MACHINE, { answer: { ...answer(), answeredAt: Timestamp.now() } });
      await assertFails(google(OWNER).doc(requestPath()).update({ answer: deleteField() }));
    });

    it("is denied alongside other field changes", async () => {
      await assertFails(
        google(OWNER).doc(requestPath()).update({ answer: answer(), sealed: "dGFtcGVyZWQ" }),
      );
      await assertFails(
        google(OWNER).doc(requestPath()).update({ answer: answer(), expiresAt: hoursFromNow(2) }),
      );
      await assertFails(google(OWNER).doc(requestPath()).update({ answer: answer(), extra: true }));
    });

    it("is denied changing other fields without an answer", async () => {
      await assertFails(google(OWNER).doc(requestPath()).update({ sealed: "dGFtcGVyZWQ" }));
    });

    it("is denied to the machine (a machine can't write an answer)", async () => {
      await assertFails(machine().doc(requestPath()).update({ answer: answer() }));
    });

    it("is denied to a non-owner", async () => {
      await assertFails(google(STRANGER).doc(requestPath()).update({ answer: answer() }));
    });

    it("is denied to the owner uid signed in anonymously", async () => {
      await assertFails(anonymous(OWNER).doc(requestPath()).update({ answer: answer() }));
    });

    it("is denied when unauthenticated", async () => {
      await assertFails(unauthenticated().doc(requestPath()).update({ answer: answer() }));
    });

    it("is denied with a decision other than approve or deny", async () => {
      await assertFails(google(OWNER).doc(requestPath()).update({ answer: answer({ decision: "maybe" }) }));
    });

    it("is denied when answeredAt is not the request time", async () => {
      await assertFails(
        google(OWNER).doc(requestPath()).update({ answer: answer({ answeredAt: Timestamp.now() }) }),
      );
    });

    it("is denied with an extra answer field", async () => {
      await assertFails(google(OWNER).doc(requestPath()).update({ answer: answer({ note: "x" }) }));
    });

    it("is denied with a missing answer field", async () => {
      for (const field of ["decision", "phone", "authenticatorData", "clientDataJSON", "signature", "answeredAt"]) {
        const partial: Record<string, unknown> = answer();
        delete partial[field];
        await assertFails(google(OWNER).doc(requestPath()).update({ answer: partial }));
      }
    });

    it("is denied with non-string signature material", async () => {
      for (const field of ["phone", "authenticatorData", "clientDataJSON", "signature"]) {
        await assertFails(google(OWNER).doc(requestPath()).update({ answer: answer({ [field]: 1 }) }));
      }
    });

    it("is denied when answer is not a map", async () => {
      await assertFails(google(OWNER).doc(requestPath()).update({ answer: "approve" }));
    });
  });

  describe("delete", () => {
    beforeEach(async () => {
      await seedMachine();
      await seedRequest();
    });

    it("is allowed for the machine", async () => {
      await assertSucceeds(machine().doc(requestPath()).delete());
    });

    it("is allowed for the owner", async () => {
      await assertSucceeds(google(OWNER).doc(requestPath()).delete());
    });

    it("is denied to another machine", async () => {
      await assertFails(machine(OTHER_MACHINE).doc(requestPath()).delete());
    });

    it("is denied to a non-owner", async () => {
      await assertFails(google(STRANGER).doc(requestPath()).delete());
    });

    it("is denied when unauthenticated", async () => {
      await assertFails(unauthenticated().doc(requestPath()).delete());
    });
  });
});

// --- everything else ----------------------------------------------------------------------------

describe("everything else", () => {
  beforeEach(() => seedMachine());

  it("denies other top-level collections", async () => {
    await assertFails(google(OWNER).doc("users/ownerUid").set({ a: 1 }));
    await assertFails(google(OWNER).doc("users/ownerUid").get());
  });

  it("denies other subcollections under a machine, even to the owner and the machine", async () => {
    await assertFails(google(OWNER).doc(`${machinePath()}/notes/n1`).set({ a: 1 }));
    await assertFails(machine().doc(`${machinePath()}/notes/n1`).get());
  });
});
