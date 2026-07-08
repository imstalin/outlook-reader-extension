let secrets: string[] = [];

export function registerSecret(value: string) {
  if (value && !secrets.includes(value)) secrets.push(value);
}

export function clearSecrets() {
  secrets = [];
}

function scrub(msg: string): string {
  let out = msg;
  for (const s of secrets) {
    if (s) out = out.split(s).join("***");
  }
  return out;
}

export const logger = {
  info(...args: unknown[]) {
    console.info("[OPA]", ...args.map(String));
  },
  warn(...args: unknown[]) {
    console.warn("[OPA]", ...args.map(String));
  },
  error(...args: unknown[]) {
    const parts = args.map((a) =>
      typeof a === "string" ? scrub(a) : a instanceof Error ? scrub(a.message) : a
    );
    console.error("[OPA]", ...parts);
  },
};
