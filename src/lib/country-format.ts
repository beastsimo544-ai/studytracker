const PLACEHOLDER_CODES = new Set(["XX", "T1", "ZZ"]);

export function normalizeCountryCode(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || PLACEHOLDER_CODES.has(code)) return null;
  return code;
}

export function countryCodeToFlag(code: string | null | undefined): string {
  const clean = normalizeCountryCode(code);
  if (!clean) return "";
  return String.fromCodePoint(
    0x1f1e6 + clean.charCodeAt(0) - 65,
    0x1f1e6 + clean.charCodeAt(1) - 65
  );
}

let cachedDisplayNames: Intl.DisplayNames | null | undefined;

export function getCountryName(code: string | null | undefined): string | null {
  const clean = normalizeCountryCode(code);
  if (!clean) return null;
  try {
    if (cachedDisplayNames === undefined) {
      cachedDisplayNames =
        typeof Intl !== "undefined" && "DisplayNames" in Intl
          ? new Intl.DisplayNames(["en"], { type: "region" })
          : null;
    }
    return cachedDisplayNames?.of(clean) || clean;
  } catch {
    return clean;
  }
}

export function formatCountryBadge(
  code: string | null | undefined
): { code: string; flag: string; name: string; label: string } | null {
  const clean = normalizeCountryCode(code);
  if (!clean) return null;
  const flag = countryCodeToFlag(clean);
  const name = getCountryName(clean) || clean;
  return { code: clean, flag, name, label: `${flag} ${name}`.trim() };
}
