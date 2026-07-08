import type { AppSettings } from "../../types/calendar";
import type { SettingsUpdate } from "../../types/settings";

interface Props {
  settings: AppSettings;
  onSave: (partial: SettingsUpdate) => Promise<AppSettings>;
  onClose: () => void;
}

export function SettingsPage({ settings, onSave, onClose }: Props) {
  return (
    <section className="panel-section settings-page">
      <header className="settings-page__header">
        <h2>Settings</h2>
        <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
          Back
        </button>
      </header>

      <fieldset>
        <legend>AI (optional)</legend>
        <label>
          API Key
          <input
            type="password"
            defaultValue={settings.ai.apiKey}
            placeholder="sk-…"
            onBlur={(e) => void onSave({ ai: { apiKey: e.target.value } })}
          />
        </label>
        <label>
          Model
          <input
            type="text"
            defaultValue={settings.ai.model}
            onBlur={(e) => void onSave({ ai: { model: e.target.value } })}
          />
        </label>
        <label>
          Base URL
          <input
            type="url"
            defaultValue={settings.ai.baseUrl}
            onBlur={(e) => void onSave({ ai: { baseUrl: e.target.value } })}
          />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            defaultChecked={settings.ai.enabled}
            onChange={(e) => void onSave({ ai: { enabled: e.target.checked } })}
          />
          Enable AI actions
        </label>
      </fieldset>

      <fieldset>
        <legend>Privacy</legend>
        <label className="checkbox">
          <input
            type="checkbox"
            defaultChecked={settings.privacy.enableCache}
            onChange={(e) =>
              void onSave({ privacy: { enableCache: e.target.checked } })
            }
          />
          Persist extracted calendar in local storage
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            defaultChecked={settings.privacy.maskDescriptionsInLogs}
            onChange={(e) =>
              void onSave({ privacy: { maskDescriptionsInLogs: e.target.checked } })
            }
          />
          Mask descriptions in console logs
        </label>
      </fieldset>

      <fieldset>
        <legend>Schedule</legend>
        <label>
          Work day start (hour, 0–23)
          <input
            type="number"
            min={0}
            max={23}
            defaultValue={Math.floor(settings.schedule.workDayStartMinutes / 60)}
            onBlur={(e) =>
              void onSave({
                schedule: {
                  workDayStartMinutes: parseInt(e.target.value, 10) * 60,
                },
              })
            }
          />
        </label>
        <label>
          Work day end (hour)
          <input
            type="number"
            min={1}
            max={24}
            defaultValue={Math.floor(settings.schedule.workDayEndMinutes / 60)}
            onBlur={(e) =>
              void onSave({
                schedule: {
                  workDayEndMinutes: parseInt(e.target.value, 10) * 60,
                },
              })
            }
          />
        </label>
      </fieldset>

      <fieldset>
        <legend>Developer</legend>
        <label className="checkbox">
          <input
            type="checkbox"
            defaultChecked={settings.preferences.useMockData}
            onChange={(e) =>
              void onSave({ preferences: { useMockData: e.target.checked } })
            }
          />
          Use mock data (test UI without Outlook/Teams)
        </label>
      </fieldset>

      <p className="settings-note">
        Calendar data is extracted from the active tab DOM only. Microsoft Graph API
        integration may be added in a future release for richer, stable access.
      </p>
    </section>
  );
}
