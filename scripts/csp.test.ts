import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { firebaseWebConfig } from "@/lib/firebase/config";
import { addScriptPolicy, hashSource, inlineScripts, policyViolations, SCRIPT_ORIGINS } from "./csp.mjs";

const page = (head: string, body = "") => `<!DOCTYPE html><html><head><meta charSet="utf-8"/>${head}</head><body>${body}</body></html>`;
const sha = (s: string) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;

describe("pinning inline scripts", () => {
  it("finds inline scripts and skips external ones", () => {
    const html = page(`<script src="/_next/static/a.js" async=""></script>`, `<script>self.__next_f.push([1])</script><script id="x">a()</script>`);
    expect(inlineScripts(html)).toEqual(["self.__next_f.push([1])", "a()"]);
    expect(hashSource("a()")).toBe(sha("a()"));
  });

  it("puts a script-src policy for exactly the page's inline scripts right after <meta charset>", () => {
    const html = page(`<script src="/a.js"></script>`, `<script>one()</script><script>two()</script><script>one()</script>`);
    const pinned = addScriptPolicy(html);
    const meta = `<meta http-equiv="Content-Security-Policy" content="script-src 'self' https://apis.google.com ${sha("one()")} ${sha("two()")}"/>`;
    expect(pinned).toBe(html.replace(`<meta charSet="utf-8"/>`, `<meta charSet="utf-8"/>${meta}`));
    expect(pinned.indexOf(meta)).toBeLessThan(pinned.indexOf("<script"));
  });

  it("refuses pages the header policy would break, and pages already pinned", () => {
    expect(policyViolations(page("", `<button onclick="x()">x</button>`))).toHaveLength(1);
    expect(policyViolations(page("", `<a href="javascript:x()">x</a>`))).toHaveLength(1);
    expect(policyViolations(page("<style>body{}</style>"))).toHaveLength(1);
    expect(policyViolations(page("", `<div style="color:red"></div>`))).toHaveLength(1);
    // Script bodies are not markup.
    expect(policyViolations(page("", `<script>"<a onclick=x style=y>"</script>`))).toEqual([]);
    expect(() => addScriptPolicy(page("", `<div style="x"></div>`))).toThrow(/inline style/);
    expect(() => addScriptPolicy(addScriptPolicy(page("")))).toThrow(/already/);
  });
});

describe("firebase.json security headers", () => {
  const hosting = JSON.parse(readFileSync(new URL("../firebase.json", import.meta.url), "utf8")).hosting;
  const all = hosting.headers.find((h: { source: string }) => h.source === "**").headers as { key: string; value: string }[];
  const header = (key: string) => all.find((h) => h.key === key)?.value;
  const csp = new Map(
    header("Content-Security-Policy")!
      .split(";")
      .map((d) => d.trim().split(/\s+/))
      .map(([name, ...values]) => [name, values] as const),
  );

  it("limits the policy to the site, Firebase and Google sign-in", () => {
    expect(csp.get("default-src")).toEqual(["'self'"]);
    // The per-page meta policy narrows 'unsafe-inline' to hashes; the origins must agree with it.
    expect(csp.get("script-src")).toEqual([...SCRIPT_ORIGINS, "'unsafe-inline'"]);
    expect(csp.get("script-src-attr")).toEqual(["'none'"]);
    expect(csp.get("style-src")).toEqual(["'self'"]);
    expect(csp.get("connect-src")).toEqual([
      "'self'",
      "https://identitytoolkit.googleapis.com",
      "https://securetoken.googleapis.com",
      "https://firestore.googleapis.com",
    ]);
    // signInWithPopup talks to the auth domain through a hidden iframe.
    expect(csp.get("frame-src")).toEqual([`https://${firebaseWebConfig.authDomain}`]);
    expect(csp.get("worker-src")).toEqual(["'self'"]);
    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'none'"]);
    expect(csp.get("frame-ancestors")).toEqual(["'none'"]);
    expect(header("Content-Security-Policy")).not.toContain("unsafe-eval");
  });

  it("sends the other hardening headers, and pins inline scripts on every build and deploy", () => {
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("X-Frame-Options")).toBe("DENY");
    // A popup for Google sign-in must keep its opener.
    expect(header("Cross-Origin-Opener-Policy")).toBe("same-origin-allow-popups");
    expect(hosting.predeploy).toEqual(["npm run build"]);
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    expect(pkg.scripts.build).toBe("next build && node scripts/csp.mjs out");
  });
});
