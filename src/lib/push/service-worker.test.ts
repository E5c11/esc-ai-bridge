import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

// public/sw.js is served as-is (it isn't bundled), so it is tested as-is: run in a fake ServiceWorkerGlobalScope.
const source = readFileSync(new URL("../../../public/sw.js", import.meta.url), "utf8");
const ORIGIN = "https://bridge.example";

interface FakeClient {
  url: string;
  focused: boolean;
  navigatedTo?: string;
  canNavigate: boolean;
  focus(): Promise<FakeClient>;
  navigate(url: string): Promise<FakeClient | null>;
}

function client(url: string, canNavigate = true): FakeClient {
  const c: FakeClient = {
    url,
    focused: false,
    canNavigate,
    async focus() {
      c.focused = true;
      return c;
    },
    async navigate(to) {
      if (!c.canNavigate) return null;
      c.navigatedTo = to;
      return c;
    },
  };
  return c;
}

function worker(windows: FakeClient[] = []) {
  const listeners = new Map<string, (event: unknown) => void>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
    skipWaiting: () => Promise.resolve(),
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) => void shown.push({ title, options }),
    },
    clients: {
      claim: () => Promise.resolve(),
      matchAll: async () => windows,
      openWindow: async (url: string) => void opened.push(url),
    },
  };
  runInNewContext(source, { self, URL });

  async function dispatch(type: string, extra: Record<string, unknown> = {}) {
    const pending: Promise<unknown>[] = [];
    listeners.get(type)!({ ...extra, waitUntil: (p: Promise<unknown>) => pending.push(p) });
    await Promise.all(pending);
  }
  return { listeners, shown, opened, dispatch };
}

describe("service worker", () => {
  it("shows the generic notification on push and ignores any payload", async () => {
    const sw = worker();
    const data = { text: () => "secret request content", json: () => ({ title: "secret" }) };
    await sw.dispatch("push", { data });
    await sw.dispatch("push", {});
    expect(sw.shown).toHaveLength(2);
    for (const { title, options } of sw.shown) {
      expect(title).toBe("escape-ai is waiting for your approval");
      expect(JSON.stringify(options)).not.toContain("secret");
      expect(options.tag).toBe("escape-ai-approval");
    }
  });

  it("has no fetch handler, so it never serves cached content", () => {
    expect(worker().listeners.has("fetch")).toBe(false);
  });

  it("closes the notification and focuses a window already on the request list", async () => {
    const list = client(`${ORIGIN}/`);
    const other = client(`${ORIGIN}/machines/`);
    const sw = worker([other, list]);
    let closed = false;
    await sw.dispatch("notificationclick", { notification: { close: () => (closed = true) } });
    expect(closed).toBe(true);
    expect(list.focused).toBe(true);
    expect(other.navigatedTo).toBeUndefined();
    expect(sw.opened).toEqual([]);
  });

  it("navigates another window of this site to the request list", async () => {
    const other = client(`${ORIGIN}/machines/`);
    const sw = worker([client("https://elsewhere.example/"), other]);
    await sw.dispatch("notificationclick", { notification: { close() {} } });
    expect(other.focused).toBe(true);
    expect(other.navigatedTo).toBe(`${ORIGIN}/`);
    expect(sw.opened).toEqual([]);
  });

  it("opens the request list when no window of this site can show it", async () => {
    const stuck = client(`${ORIGIN}/machines/`, false);
    const sw = worker([client("https://elsewhere.example/"), stuck]);
    await sw.dispatch("notificationclick", { notification: { close() {} } });
    expect(sw.opened).toEqual([`${ORIGIN}/`]);
  });
});
