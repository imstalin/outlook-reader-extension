/**
 * Content script.
 *
 * Responsibilities:
 *   1. Detect GitLab issue and merge-request pages (heuristic — works on
 *      gitlab.com and self-hosted instances because the URL shape is identical).
 *   2. Inject a floating launcher button and a slide-in iframe that hosts the
 *      React sidebar.
 *   3. Bridge messages between the sidebar (cross-origin iframe → window.postMessage)
 *      and the GitLab page DOM (for "Insert Reply" and "read current URL" actions).
 *
 * We do *not* scrape the issue body from the DOM. The sidebar asks the
 * background worker to fetch authoritative data via the GitLab API instead.
 * DOM access is reserved for two things:
 *   - reading window.location.href
 *   - inserting text into the comment textarea
 */
(function init() {
  if (window.__ggaInjected) return;
  window.__ggaInjected = true;

  console.info(
    "%c[GGA]%c content script loaded on " + window.location.href,
    "background:#fc6d26;color:#fff;padding:2px 6px;border-radius:3px;font-weight:600",
    ""
  );

  function isSupportedPage() {
    // GitLab uses both legacy /-/issues/<iid> and the newer unified
    // /-/work_items/<iid> path. Merge requests stay on /-/merge_requests/<iid>.
    return /\/-\/(issues|work_items|merge_requests)\/\d+/.test(
      window.location.pathname
    );
  }

  if (!isSupportedPage()) {
    // Listen for SPA navigations (GitLab uses turbolinks-style nav in places).
    let lastHref = window.location.href;
    const interval = setInterval(() => {
      if (window.location.href !== lastHref) {
        lastHref = window.location.href;
        if (isSupportedPage() && !document.getElementById("gga-launcher")) {
          inject();
        }
      }
    }, 1000);
    // Stop checking after 5 minutes to avoid burning CPU on long-lived tabs.
    setTimeout(() => clearInterval(interval), 5 * 60 * 1000);
    return;
  }

  inject();

  // Allow the background service worker (triggered by the toolbar icon, a
  // future context menu, or a keyboard command) to force the launcher visible
  // again on this tab.
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "gga:showLauncher") {
      const wrap = document.getElementById("gga-launcher-wrap");
      if (wrap) {
        wrap.style.display = "flex";
        try {
          sessionStorage.removeItem("ggaHiddenForSession");
        } catch {}
      }
      sendResponse({ ok: true });
      return false;
    }
  });

  // Per-tab visibility state. We use sessionStorage so it resets when the
  // user closes the tab but persists across SPA navigations inside it.
  const HIDDEN_KEY = "ggaHiddenForSession";
  function isHidden() {
    try {
      return sessionStorage.getItem(HIDDEN_KEY) === "1";
    } catch {
      return false;
    }
  }
  function setHidden(v) {
    try {
      if (v) sessionStorage.setItem(HIDDEN_KEY, "1");
      else sessionStorage.removeItem(HIDDEN_KEY);
    } catch {}
  }

  function inject() {
    // Wrapper that holds both the launcher pill and the small hide ("×") badge.
    const wrap = document.createElement("div");
    wrap.id = "gga-launcher-wrap";
    Object.assign(wrap.style, {
      position: "fixed",
      right: "12px",
      bottom: "12px",
      zIndex: "2147483646",
      display: isHidden() ? "none" : "flex",
      alignItems: "center",
      gap: "6px",
      fontFamily:
        "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    });

    // Floating launcher button.
    const launcher = document.createElement("button");
    launcher.id = "gga-launcher";
    launcher.type = "button";
    launcher.title = "GitLab Governance Assistant (Alt+Shift+G to toggle)";
    launcher.textContent = "GGA";
    Object.assign(launcher.style, {
      padding: "10px 14px",
      borderRadius: "999px",
      border: "1px solid #fc6d26",
      background: "#fc6d26",
      color: "#fff",
      fontWeight: "600",
      fontSize: "12px",
      cursor: "pointer",
      boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
    });

    // Small dismiss badge — hides the launcher for this tab session.
    const hideBtn = document.createElement("button");
    hideBtn.id = "gga-hide";
    hideBtn.type = "button";
    hideBtn.title = "Hide GGA on this tab (Alt+Shift+G to bring it back)";
    hideBtn.textContent = "×";
    Object.assign(hideBtn.style, {
      width: "22px",
      height: "22px",
      lineHeight: "20px",
      textAlign: "center",
      borderRadius: "999px",
      border: "1px solid #d1d5db",
      background: "#ffffff",
      color: "#6b7280",
      fontSize: "14px",
      fontWeight: "600",
      cursor: "pointer",
      boxShadow: "0 2px 6px rgba(0,0,0,0.1)",
      padding: "0",
    });

    const iframe = document.createElement("iframe");
    iframe.id = "gga-sidebar";
    iframe.src = chrome.runtime.getURL("sidebar.html");
    Object.assign(iframe.style, {
      position: "fixed",
      top: "0",
      right: "0",
      width: "420px",
      height: "100vh",
      border: "none",
      borderLeft: "1px solid #e5e7eb",
      background: "#fff",
      zIndex: "2147483647",
      boxShadow: "-4px 0 16px rgba(0,0,0,0.08)",
      transform: "translateX(100%)",
      transition: "transform 200ms ease-out",
    });

    let open = false;
    function toggleSidebar(force) {
      open = typeof force === "boolean" ? force : !open;
      iframe.style.transform = open ? "translateX(0)" : "translateX(100%)";
      launcher.textContent = open ? "Close GGA" : "GGA";
    }

    function setLauncherVisible(visible) {
      wrap.style.display = visible ? "flex" : "none";
      setHidden(!visible);
      if (!visible) toggleSidebar(false); // also close the sidebar when hiding
    }

    launcher.addEventListener("click", () => toggleSidebar());
    hideBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      setLauncherVisible(false);
    });

    wrap.appendChild(hideBtn);
    wrap.appendChild(launcher);
    document.body.appendChild(iframe);
    document.body.appendChild(wrap);

    // Global keyboard shortcut: Alt+Shift+G toggles launcher visibility.
    // When the launcher is hidden, it also re-shows it. When visible, it
    // opens/closes the sidebar — one shortcut, both jobs.
    document.addEventListener("keydown", (e) => {
      if (!e.altKey || !e.shiftKey) return;
      if (e.key !== "G" && e.key !== "g") return;
      e.preventDefault();
      if (isHidden()) {
        setLauncherVisible(true);
        toggleSidebar(true);
      } else {
        toggleSidebar();
      }
    });

    // ----- Message bridge between sidebar iframe and the page -----
    async function handleSidebarMessageScoped(msg) {
      switch (msg.type) {
        case "getUrl":
          return { ok: true, url: window.location.href };
        case "insertReply":
          return insertReplyIntoComposer(msg.payload?.text || "");
        case "closeSidebar":
          toggleSidebar(false);
          return { ok: true };
        case "hideLauncher":
          setLauncherVisible(false);
          return { ok: true };
        default:
          return { ok: false, error: "unknown sidebar message" };
      }
    }

    window.addEventListener("message", (event) => {
      if (event.source !== iframe.contentWindow) return;
      const msg = event.data;
      if (!msg || typeof msg !== "object" || msg.__gga !== true) return;
      handleSidebarMessageScoped(msg).then((response) => {
        iframe.contentWindow.postMessage(
          { __gga: true, replyTo: msg.id, response },
          "*"
        );
      });
    });

    // Tell the sidebar what URL we are on (used for first analyze).
    function pushUrl() {
      iframe.contentWindow?.postMessage(
        { __gga: true, event: "url", url: window.location.href },
        "*"
      );
    }
    iframe.addEventListener("load", () => {
      pushUrl();
      // Make sure the sidebar starts closed on first paint.
      toggleSidebar(false);
    });

    // Re-push URL on SPA navigations.
    let lastHref = window.location.href;
    setInterval(() => {
      if (window.location.href !== lastHref) {
        lastHref = window.location.href;
        pushUrl();
      }
    }, 1000);
  }

  /**
   * Insert text into the GitLab issue/MR comment composer. We try the most
   * common selectors GitLab has shipped over the years and fall back to a
   * `[contenteditable]` if needed. The text is *prepended* to whatever the user
   * already typed — we never overwrite their work.
   */
  function insertReplyIntoComposer(text) {
    if (!text) return { ok: false, error: "empty text" };
    const candidates = [
      "textarea#note-body",
      "textarea[name='note[note]']",
      "textarea.js-gfm-input",
      ".js-main-target-form textarea",
      "textarea[aria-label*='comment' i]",
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (el && el instanceof HTMLTextAreaElement) {
        const prefix = el.value ? el.value.trimEnd() + "\n\n" : "";
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLTextAreaElement.prototype,
          "value"
        ).set;
        setter.call(el, prefix + text);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.focus();
        // Give the user a visual cue that we wrote something.
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        return { ok: true, target: sel };
      }
    }
    // Last resort: a focused contenteditable (GitLab rich text mode).
    const ce = document.querySelector("[contenteditable='true']:focus, .ProseMirror");
    if (ce) {
      ce.focus();
      document.execCommand("insertText", false, text);
      return { ok: true, target: "contenteditable" };
    }
    return {
      ok: false,
      error:
        "Could not find the comment box. Click into the GitLab comment field and try again.",
    };
  }
})();
