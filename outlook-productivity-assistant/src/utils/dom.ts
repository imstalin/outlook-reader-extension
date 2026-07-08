import type { Person } from "../types/thread";

const EMAIL_REGEX = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/;
const EMAIL_REGEX_GLOBAL = /([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/g;

export function querySelectorFirst(
  root: ParentNode,
  selectors: string[]
): Element | null {
  for (const sel of selectors) {
    try {
      const el = root.querySelector(sel);
      if (el) return el;
    } catch {
      /* invalid selector */
    }
  }
  return null;
}

export function querySelectorAllUnion(
  root: ParentNode,
  selectors: string[]
): Element[] {
  const seen = new Set<Element>();
  const out: Element[] = [];
  for (const sel of selectors) {
    try {
      for (const el of root.querySelectorAll(sel)) {
        if (!seen.has(el)) {
          seen.add(el);
          out.push(el);
        }
      }
    } catch {
      /* ignore */
    }
  }
  return out;
}

export function textOfFirst(root: ParentNode, selectors: string[]): string {
  const el = querySelectorFirst(root, selectors);
  return el ? normalizeWhitespace(el.textContent || "") : "";
}

export function normalizeWhitespace(s: string): string {
  if (!s) return "";
  return String(s)
    .replace(/\u00A0/g, " ")
    .replace(/[\t ]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function htmlToPlainText(html: string): string {
  if (!html) return "";
  try {
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    doc.querySelectorAll("script, style, noscript").forEach((n) => n.remove());
    doc.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
    doc.querySelectorAll("li").forEach((li) => {
      li.prepend(doc.createTextNode("• "));
      li.append(doc.createTextNode("\n"));
    });
    doc
      .querySelectorAll("p, div, tr, h1, h2, h3, h4, h5, h6")
      .forEach((blk) => blk.append(doc.createTextNode("\n")));
    return normalizeWhitespace(doc.body?.textContent || "");
  } catch {
    return normalizeWhitespace(String(html).replace(/<[^>]+>/g, " "));
  }
}

export function sanitizeHtml(html: string): string {
  if (!html) return "";
  try {
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    doc
      .querySelectorAll("script, style, link, meta, iframe, object, embed")
      .forEach((n) => n.remove());
    for (const el of doc.body?.querySelectorAll("*") ?? []) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith("on")) el.removeAttribute(attr.name);
        else if (
          (name === "href" || name === "src") &&
          /^\s*javascript:/i.test(attr.value)
        )
          el.removeAttribute(attr.name);
      }
    }
    return doc.body?.innerHTML ?? "";
  } catch {
    return "";
  }
}

export function extractEmailAddress(str: string): string {
  const m = String(str || "").match(EMAIL_REGEX);
  return m ? m[1].toLowerCase() : "";
}

export function extractAllEmailAddresses(str: string): string[] {
  const out = new Set<string>();
  for (const m of String(str || "").matchAll(EMAIL_REGEX_GLOBAL)) out.add(m[1].toLowerCase());
  return [...out];
}

export function parsePersona(el: Element | null): Person | null {
  if (!el) return null;
  const aria = el.getAttribute("aria-label");
  const title = el.getAttribute("title");
  const text = (el.textContent || "").trim();
  const source = aria || title || text || "";
  const email = extractEmailAddress(source);
  let name = source
    .replace(EMAIL_REGEX_GLOBAL, "")
    .replace(/[<>]/g, "")
    .replace(/,\s*Tap to view profile.*$/i, "")
    .replace(/[,;]\s*$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!name || /@/.test(name)) {
    name = (el.textContent || "").replace(EMAIL_REGEX_GLOBAL, "").trim();
  }
  if (!name && !email) return null;
  return { name: name || email, email: email || "" };
}

export function fastHash(str: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return ("00000000" + h.toString(16)).slice(-8);
}

export function truncate(str: string, max: number): string {
  if (!str) return "";
  return str.length > max ? str.slice(0, max) + "\n…[truncated]" : str;
}

export { EMAIL_REGEX, EMAIL_REGEX_GLOBAL };
