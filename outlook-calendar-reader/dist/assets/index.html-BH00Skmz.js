import { r as reactExports, s as sendMessage, j as jsxRuntimeExports, c as client, R as React } from "./sidepanel-BnHKcJhd.js";
import { M as MSG } from "./messages-BHZx8eeC.js";
function PopupSettings() {
  const [settings, setSettings] = reactExports.useState(null);
  reactExports.useEffect(() => {
    void sendMessage({ type: MSG.GET_SETTINGS }).then(setSettings);
  }, []);
  const openSidePanel = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId && chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    }
  };
  if (!settings) return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "popup", children: "Loading…" });
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "popup", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: "Calendar Reader" }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "popup__hint", children: "Open Outlook or Teams Calendar, then use the side panel to view extracted meetings." }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "btn btn--primary", onClick: () => void openSidePanel(), children: "Open side panel" }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "checkbox popup__field", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(
        "input",
        {
          type: "checkbox",
          checked: settings.preferences.useMockData,
          onChange: (e) => void sendMessage({
            type: MSG.SET_SETTINGS,
            payload: { preferences: { useMockData: e.target.checked } }
          }).then(setSettings)
        }
      ),
      "Use mock data for testing"
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "popup__footer", children: "Full settings available in the side panel." })
  ] });
}
client.createRoot(document.getElementById("root")).render(
  /* @__PURE__ */ jsxRuntimeExports.jsx(React.StrictMode, { children: /* @__PURE__ */ jsxRuntimeExports.jsx(PopupSettings, {}) })
);
//# sourceMappingURL=index.html-BH00Skmz.js.map
