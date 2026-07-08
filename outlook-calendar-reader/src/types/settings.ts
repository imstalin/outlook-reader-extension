import type { AppSettings } from "../types/calendar";

export type SettingsUpdate = {
  ai?: Partial<AppSettings["ai"]>;
  privacy?: Partial<AppSettings["privacy"]>;
  schedule?: Partial<AppSettings["schedule"]>;
  preferences?: Partial<AppSettings["preferences"]>;
  gitlab?: Partial<NonNullable<AppSettings["gitlab"]>>;
};
