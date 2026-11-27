// Helpers for reading the logged-in admin's session safely.
// A malformed value here used to throw during render and blank the whole app.

const STORAGE_KEY = "login_farevet_formData";

/** Returns the stored admin object, or {} if missing/corrupt. */
export function getStoredAdmin() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (!parsed || typeof parsed !== "object") return {};
    // Some login responses wrap the record (e.g. { result, data: {...} } or data: [{...}])
    if (!parsed.admin_type && parsed.data) {
      const inner = Array.isArray(parsed.data) ? parsed.data[0] : parsed.data;
      if (inner && typeof inner === "object") return { ...parsed, ...inner };
    }
    return parsed;
  } catch (err) {
    console.error("[adminSession] Could not read stored admin data:", err);
    return {};
  }
}

/** Strips every backslash plus surrounding quotes / brackets / slashes / spaces. */
function cleanPageLabel(value) {
  return String(value ?? "")
    .replace(/\\/g, "")
    .replace(/^[\\/"'\s[\]]+|[\\/"'\s[\]]+$/g, "")
    .trim();
}

/**
 * Normalizes a sub-admin's `pages` value into a clean, de-duplicated list of labels.
 *
 * api.php escapes quotes when it saves `pages`, so it comes back as
 * `[\"My Work\",\"Quotes\"]` (not valid JSON), and older rows that were
 * re-saved have piled up extra backslashes (`\\\\My Work\\\\`). Page labels
 * never contain backslashes or commas, so: drop all backslashes, split on
 * commas, trim quotes/brackets, remove empties and duplicates.
 *
 * Accepts arrays, JSON strings, escaped / double-encoded JSON, comma-separated
 * strings, and null / "" / "undefined" / "null".
 */
export function parseAdminPages(rawPages) {
  if (rawPages == null) return [];
  const items = Array.isArray(rawPages)
    ? rawPages.flatMap((p) => String(p ?? "").split(","))
    : String(rawPages).replace(/\\/g, "").split(",");

  const seen = new Set();
  const out = [];
  items.forEach((item) => {
    const label = cleanPageLabel(item);
    if (!label || label === "undefined" || label === "null" || seen.has(label)) return;
    seen.add(label);
    out.push(label);
  });
  return out;
}

/** Back-compat name; every caller now gets the normalized list. */
export const parsePermittedPages = parseAdminPages;
