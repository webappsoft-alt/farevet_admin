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
    if (label.startsWith(PROFILE_PREFIX)) return; // profile markers are not pages
    seen.add(label);
    out.push(label);
  });
  return out;
}

/*
 * Navigator profile (name + photo) storage.
 * The `admin` table has no name / image columns, so the profile is stored as
 * marker entries inside the existing `pages` list: "@name=<urlencoded>" and
 * "@image=<upload file_name>". URL-encoding keeps commas, quotes and slashes out,
 * so the markers survive api.php's escaping. Remove once `admin.name` / `admin.image` exist.
 */
const PROFILE_PREFIX = "@";

function decode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** { name, image, role } stored in a sub-admin's `pages` value ("" when not set). */
export function parseAdminProfile(rawPages) {
  const profile = { name: "", image: "", role: "" };
  if (rawPages == null) return profile;
  const items = Array.isArray(rawPages) ? rawPages : String(rawPages).replace(/\\/g, "").split(",");
  items.forEach((item) => {
    const label = cleanPageLabel(item);
    if (label.startsWith("@name=")) profile.name = decode(label.slice(6)).trim();
    if (label.startsWith("@image=")) profile.image = decode(label.slice(7)).trim();
    if (label.startsWith("@role=")) profile.role = decode(label.slice(6)).trim();
  });
  return profile;
}

/**
 * Page labels + profile markers, ready to JSON.stringify into `pages`.
 * `role` is the Ask FareVet navigator role ("@role=navigator_vet"), kept here
 * until the admin table gets its own role column.
 */
export function buildPagesWithProfile(pages, { name = "", image = "", role = "" } = {}) {
  const list = parseAdminPages(pages);
  if (String(role).trim()) list.push(`@role=${encodeURIComponent(String(role).trim())}`);
  if (String(name).trim()) list.push(`@name=${encodeURIComponent(String(name).trim())}`);
  if (String(image).trim()) list.push(`@image=${encodeURIComponent(String(image).trim())}`);
  return list;
}

/** Back-compat name; every caller now gets the normalized list. */
export const parsePermittedPages = parseAdminPages;
