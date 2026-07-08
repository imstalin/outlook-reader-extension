/** DOM helpers shared by Outlook and Teams extractors. */

export function querySelectorFirst(
  root: ParentNode,
  selectors: readonly string[]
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
  selectors: readonly string[]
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
      /* invalid selector */
    }
  }
  return out;
}

export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function textOf(el: Element | null): string {
  if (!el) return "";
  const aria = el.getAttribute("aria-label");
  const title = el.getAttribute("title");
  const txt = (el.textContent || "").trim();
  return normalizeWhitespace(aria || title || txt);
}

export function getVisibleText(el: Element): string {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const style = window.getComputedStyle(parent);
      if (style.display === "none" || style.visibility === "hidden") {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const parts: string[] = [];
  while (walker.nextNode()) {
    const t = (walker.currentNode.textContent || "").trim();
    if (t) parts.push(t);
  }
  return normalizeWhitespace(parts.join(" "));
}

export function isElementVisible(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none" && style.opacity !== "0";
}

export function findTeamsLink(text: string): string | undefined {
  const m = text.match(
    /https?:\/\/(?:teams\.microsoft\.com|teams\.live\.com|teams\.cloud\.microsoft)\/[^\s"'<>]+/i
  );
  return m?.[0];
}

export function extractLinksFromElement(el: Element): string[] {
  const links: string[] = [];
  if (el instanceof HTMLAnchorElement && el.href) links.push(el.href);
  for (const a of el.querySelectorAll("a[href]")) {
    if (a instanceof HTMLAnchorElement && a.href) links.push(a.href);
  }
  return links;
}

export function ancestorMatches(el: Element, maxDepth: number, predicate: (e: Element) => boolean): boolean {
  let cur: Element | null = el;
  let depth = 0;
  while (cur && depth < maxDepth) {
    if (predicate(cur)) return true;
    cur = cur.parentElement;
    depth++;
  }
  return false;
}

export function uniqueBy<T>(items: T[], keyFn: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
