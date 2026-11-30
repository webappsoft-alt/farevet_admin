// Single source of truth for admin roles, page permissions and the routes each
// permission unlocks. Used by the sidebar, the private route guard, login
// redirects and the Sub-Admin form.

import { getStoredAdmin, parseAdminPages, parseAdminProfile } from "./adminSession";

export const ADMIN_UPLOAD_BASE = "https://danishgoheer.com/farevet_app/upload";
export const adminImageUrl = (fileName) =>
  !fileName ? "" : /^https?:\/\//i.test(fileName) ? fileName : `${ADMIN_UPLOAD_BASE}/${fileName}`;

/** Pages a FareVet Care Navigator gets by default (Sub-Admin form preset). */
export const CARE_NAVIGATOR_PAGES = [
  "My Work",
  "Closed Cases",
  "Ask FareVet Chat",
  "Quotes",
  "Callbacks",
  "Reports & Savings",
];

/** Always reachable for any logged-in admin account. */
const ALWAYS_ALLOWED_PAGES = ["Dashboard", "Change Password"];
const ALWAYS_ALLOWED_PATHS = ["/video-call"];

/**
 * Permission label -> route prefixes. A route is allowed when the path equals a
 * prefix or starts with `${prefix}/`. Labels match the sidebar `items` labels.
 */
export const PAGE_ROUTES = {
  Dashboard: ["/dashboard"],
  "Partner Management": ["/partners"],
  "Intelligence Reports": ["/reports"],
  "Individual Users": ["/individual-users"],
  Vets: ["/vets"],
  "Vet Pro": ["/vet-pro"],
  "Services List": ["/service-names", "/update-service-name", "/update-sub-service-name"],
  Services: ["/services"],
  Business: ["/business"],
  "Claim Business": ["/claim-business"],
  "Reported Cost": ["/reported-cost"],
  "Sub Admin": ["/sub-admin"],
  Application: ["/application"],
  "Education Articles": ["/education-articles"],
  Medication: ["/medication"],
  Appointments: ["/appointments"],
  Deals: ["/deals"],
  "Pet Insurance": ["/pet-insurance"],
  "Vet Bills": ["/vet-bills"],
  Community: ["/community"],
  "Community Reports": ["/community-reports"],
  "Community Messages": ["/messge-community"],
  Emergency: ["/emergency"],
  Quotes: ["/quotes"],
  "Fund Campaign": ["/fund_campaign"],
  "Services Budget": ["/pet_services_budget"],
  "FareVet Intelligence Report": ["/farevet-intelligence"],
  "Customer Support": ["/support"],
  Rewards: ["/reward"],
  Chat: ["/chat"],
  "Change Password": ["/change-password"],
  // Care Navigator workflow
  "My Work": ["/my-work"],
  "Closed Cases": ["/my-work"],
  "Ask FareVet Chat": ["/ask-farevet-chat"],
  Callbacks: ["/callbacks"],
  "Reports & Savings": ["/reports-savings"],
};

/** Options for the Sub-Admin "Select Pages" picker, in sidebar order. */
export const PAGE_PERMISSION_OPTIONS = Object.keys(PAGE_ROUTES).map((label) => ({
  value: label,
  label,
}));

export const ROLE_MAIN = "main";
export const ROLE_SUB_ADMIN = "sub_admin";
export const ROLE_VET = "vet";

/**
 * Resolves the logged-in account's role.
 *  - "main": full access. Legacy main-admin logins that carry no admin_type are
 *    treated as main so existing owners are never locked out.
 *  - "care_navigator": a sub-admin whose pages include "My Work".
 *  - "sub_admin": any other restricted admin_type (including unknown values,
 *    which are restricted rather than falling through to the full menu).
 *  - "vet": vet portal login.
 */
export function getAdminRole(admin = getStoredAdmin(), userType = readUserType()) {
  if (userType === ROLE_VET) return ROLE_VET;
  const type = String(admin?.admin_type || "").trim().toLowerCase();
  if (!type || type === ROLE_MAIN) return ROLE_MAIN;
  const pages = parseAdminPages(admin?.pages);
  if (type === "care_navigator" || pages.includes("My Work")) return "care_navigator";
  return ROLE_SUB_ADMIN;
}

export function isRestrictedRole(role) {
  return role === ROLE_SUB_ADMIN || role === "care_navigator";
}

export function getRoleLabel(role) {
  if (role === ROLE_MAIN) return "Admin";
  if (role === "care_navigator") return "FareVet Care Navigator";
  if (role === ROLE_SUB_ADMIN) return "Sub Admin · FareVet";
  if (role === ROLE_VET) return "Vet";
  return "Admin";
}

function readUserType() {
  try {
    return window.localStorage.getItem("user_type") || "";
  } catch {
    return "";
  }
}

/** Permission labels the account may open (null = unrestricted). */
export function getAllowedPages(admin = getStoredAdmin(), role = getAdminRole(admin)) {
  if (role === ROLE_MAIN) return null;
  if (role === ROLE_VET) return ["Profile", "Chat"];
  const pages = parseAdminPages(admin?.pages);
  return Array.from(new Set([...pages, ...ALWAYS_ALLOWED_PAGES]));
}

const matchesPrefix = (pathname, prefix) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

export function isPathAllowed(pathname, admin = getStoredAdmin(), role = getAdminRole(admin)) {
  if (role === ROLE_MAIN) return true;
  if (ALWAYS_ALLOWED_PATHS.some((p) => matchesPrefix(pathname, p))) return true;
  if (role === ROLE_VET) {
    return ["/profile", "/chat"].some((p) => matchesPrefix(pathname, p));
  }
  const allowed = getAllowedPages(admin, role) || [];
  return allowed.some((label) =>
    (PAGE_ROUTES[label] || []).some((prefix) => matchesPrefix(pathname, prefix)),
  );
}

/** Where an account should land after login or when it hits a blocked route. */
export function getDefaultAdminPath(admin = getStoredAdmin(), role = getAdminRole(admin)) {
  if (role === ROLE_VET) return "/profile";
  if (role === "care_navigator") return "/my-work";
  return "/dashboard";
}

/**
 * The logged-in staff identity used for "Assigned to me", notifications,
 * "Viewing as …" and the sidebar footer. The name falls back to the email
 * prefix, then to the role ("Admin" / "Care Navigator").
 */
export function getCurrentStaff(admin = getStoredAdmin()) {
  const role = getAdminRole(admin);
  const id = String(admin?.user_id ?? admin?.id ?? "").trim();
  const fullName = [admin?.first_name, admin?.last_name].filter(Boolean).join(" ");
  const profile = parseAdminProfile(admin?.pages);
  const name =
    profile.name ||
    String(admin?.name || fullName || "").trim() ||
    String(admin?.email || "").split("@")[0] ||
    (role === ROLE_MAIN ? "Admin" : role === "care_navigator" ? "Care Navigator" : "Sub Admin");
  return {
    id: id || "me",
    name,
    hasProfileName: Boolean(profile.name),
    email: String(admin?.email || ""),
    image: adminImageUrl(profile.image || admin?.image || ""),
    role,
    roleLabel: getRoleLabel(role),
  };
}
