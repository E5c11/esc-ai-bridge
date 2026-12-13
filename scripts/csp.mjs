// Pins every inline script of the static export by hash (run after `next build`, see package.json "build").
//
// The App Router can't export a page without inline scripts: it streams its React Server Component payload as
// `<script>self.__next_f.push(...)</script>`. A static site has no per-request nonce, and those scripts change with
// every build, so firebase.json can't list their hashes. Instead this step writes a second policy into each page:
//
//   <meta http-equiv="Content-Security-Policy" content="script-src 'self' https://apis.google.com 'sha256-…' …">
//
// A browser enforces every policy it is given, so a script must pass both firebase.json's header (which has to
// allow 'unsafe-inline') and this one (which allows only the exact inline scripts of that page). The step fails the
// build if a page has an inline event handler, a `javascript:` URL or an inline style, all of which the header
// policy forbids.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Script origins besides the inline scripts: the site itself and Google's API loader used by Firebase sign-in. */
export const SCRIPT_ORIGINS = ["'self'", "https://apis.google.com"];

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const CSP_META = /<meta\b[^>]*http-equiv=["']?content-security-policy/i;

/** The contents of a page's inline scripts (those without `src`), exactly as the browser hashes them. */
export function inlineScripts(html) {
  const found = [];
  for (const [, attributes, body] of html.matchAll(SCRIPT)) {
    if (!/\bsrc\s*=/i.test(attributes)) found.push(body);
  }
  return found;
}

/** A CSP hash source for one inline script. */
export function hashSource(body) {
  return `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`;
}

/** Reasons a page can't be served under the header policy (script-src-attr 'none', style-src 'self'). */
export function policyViolations(html) {
  const problems = [];
  // Attributes only: look inside tags, outside of script bodies.
  const markup = html.replace(SCRIPT, (_, attributes) => `<script${attributes}>`);
  for (const tag of markup.match(/<[a-z][^>]*>/gi) ?? []) {
    if (/\son[a-z]+\s*=/i.test(tag)) problems.push(`inline event handler in ${tag.slice(0, 80)}`);
    if (/\s(href|src|action|formaction)\s*=\s*["']?\s*javascript:/i.test(tag)) problems.push(`javascript: URL in ${tag.slice(0, 80)}`);
    if (/\sstyle\s*=/i.test(tag)) problems.push(`inline style attribute in ${tag.slice(0, 80)}`);
    if (/^<style\b/i.test(tag)) problems.push("inline <style> element");
  }
  return problems;
}

/** Returns the page with a `script-src` policy for exactly its inline scripts, as the first thing in `<head>`. */
export function addScriptPolicy(html) {
  if (CSP_META.test(html)) throw new Error("the page already has a Content-Security-Policy meta tag");
  const problems = policyViolations(html);
  if (problems.length > 0) throw new Error(problems.join("; "));

  const sources = [...SCRIPT_ORIGINS, ...new Set(inlineScripts(html).map(hashSource))];
  const meta = `<meta http-equiv="Content-Security-Policy" content="script-src ${sources.join(" ")}"/>`;
  // After <meta charset> when it opens <head> (it must come early), and in any case before the first script.
  const head = /<head\b[^>]*>(\s*<meta\s+charset=["']?[^"'>\s]+["']?\s*\/?>)?/i.exec(html);
  if (!head) throw new Error("the page has no <head>");
  const at = head.index + head[0].length;
  const firstScript = html.search(/<script\b/i);
  if (firstScript !== -1 && firstScript < at) throw new Error("a script comes before <head>");
  return html.slice(0, at) + meta + html.slice(at);
}

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".html"))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** Rewrites every page of the export in `outDir`; returns how many it pinned. */
export function pinExport(outDir) {
  const files = htmlFiles(outDir);
  if (files.length === 0) throw new Error(`no pages found in ${outDir}; run next build first`);
  for (const file of files) {
    try {
      writeFileSync(file, addScriptPolicy(readFileSync(file, "utf8")));
    } catch (error) {
      throw new Error(`${file}: ${error instanceof Error ? error.message : error}`);
    }
  }
  return files.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outDir = process.argv[2] ?? "out";
  try {
    console.log(`csp: pinned the inline scripts of ${pinExport(outDir)} pages in ${outDir}`);
  } catch (error) {
    console.error(`csp: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}
