import { useEffect, useState } from "react";
import type { AppSettings } from "../types/calendar";
import { MSG } from "../types/messages";
import { sendMessage } from "../sidepanel/bridge";

export function PopupSettings() {
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    void sendMessage<AppSettings>({ type: MSG.GET_SETTINGS }).then(setSettings);
  }, []);

  const openSidePanel = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.windowId && chrome.sidePanel?.open) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
    }
  };

  if (!settings) return <div className="popup">Loading…</div>;

  return (
    <div className="popup">
      <h1>Calendar Reader</h1>
      <p className="popup__hint">
        Open Outlook or Teams Calendar, then use the side panel to view extracted meetings.
      </p>
      <button type="button" className="btn btn--primary" onClick={() => void openSidePanel()}>
        Open side panel
      </button>
      <label className="checkbox popup__field">
        <input
          type="checkbox"
          checked={settings.preferences.useMockData}
          onChange={(e) =>
            void sendMessage<AppSettings>({
              type: MSG.SET_SETTINGS,
              payload: { preferences: { useMockData: e.target.checked } },
            }).then(setSettings)
          }
        />
        Use mock data for testing
      </label>
      <p className="popup__footer">
        Full settings available in the side panel.
      </p>
    </div>
  );
}
