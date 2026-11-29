const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;
const MULTILINE_CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const HTML_ANGLE_BRACKETS_RE = /[<>]/g;
const SAFE_DATA_IMAGE_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

/**
 * Sanitizes single-line user text (e.g. subject names, exam titles, usernames)
 * by removing control characters, angle brackets, collapsing whitespace, and capping length.
 */
export function sanitizeText(value: string, maxLength = 80): string {
  return value
    .replace(CONTROL_CHARS_RE, " ")
    .replace(HTML_ANGLE_BRACKETS_RE, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/**
 * Sanitizes multi-line user text (e.g. study notes, feedback descriptions)
 * while preserving newlines and stripping HTML angle brackets / control characters.
 */
export function sanitizeMultilineText(value: string, maxLength = 500): string {
  return value
    .replace(MULTILINE_CONTROL_CHARS_RE, "")
    .replace(HTML_ANGLE_BRACKETS_RE, "")
    .trim()
    .slice(0, maxLength);
}

/**
 * Validates avatar and custom media URLs so only safe HTTP(S) or raster
 * base64 data URIs are rendered (blocks javascript:, vbscript:, data:text/html, SVG).
 */
export function sanitizeMediaUrl(
  url: string | null | undefined
): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  if (SAFE_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }

  return null;
}
