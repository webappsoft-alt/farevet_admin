/* eslint-disable no-unused-vars */
import React, { Fragment, useState, useEffect, useRef, useMemo } from "react";
import { Menu, MenuItem, Sidebar, SubMenu } from "react-pro-sidebar";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Menu as DropdownMenu, Transition } from '@headlessui/react';
import { message } from 'antd';
import { getStoredAdmin } from "../../lib/adminSession";
import {
  HiOutlineSquares2X2,
  HiOutlineUsers,
  HiOutlineUserGroup,
  HiOutlineStar,
  HiOutlineQueueList,
  HiOutlineCog6Tooth,
  HiOutlineBuildingOffice2,
  HiOutlineMapPin,
  HiOutlinePresentationChartBar,
  HiOutlineShieldCheck,
  HiOutlineClipboardDocumentCheck,
  HiOutlineBookOpen,
  HiOutlineBeaker,
  HiOutlineCalendarDays,
  HiOutlineTag,
  HiOutlineReceiptPercent,
  HiOutlineCreditCard,
  HiOutlineGlobeAlt,
  HiOutlineChatBubbleLeftRight,
  HiOutlineExclamationTriangle,
  HiOutlineFlag,
  HiOutlineDocumentText,
  HiOutlineArrowTrendingUp,
  HiOutlineChartBar,
  HiOutlinePresentationChartLine,
  HiOutlineQuestionMarkCircle,
  HiOutlineChatBubbleOvalLeftEllipsis,
  HiOutlineLockClosed,
  HiOutlineUserCircle,
  HiOutlineBriefcase,
  HiOutlineChevronUpDown,
  HiOutlineArrowRightOnRectangle,
  HiOutlineClipboardDocumentList,
  HiOutlineArchiveBox,
  HiOutlinePhone,
  HiOutlineChartPie,
  HiOutlineChatBubbleLeftEllipsis,
} from "react-icons/hi2";
import {
  ROLE_MAIN,
  ROLE_VET,
  getAdminRole,
  getAllowedPages,
  getCurrentStaff,
  getDefaultAdminPath,
  getRoleLabel,
} from "../../lib/adminPermissions";
import useWorkItems, { countMine } from "../careNavigator/useWorkItems";
import useInboxAlerts from "../careNavigator/useInboxAlerts";
import useCurrentStaff from "../careNavigator/useCurrentStaff";
import StaffAvatar from "../careNavigator/StaffAvatar";
import "../careNavigator/careNavigator.scss";
import { useAuth } from "../authRoutes/useAuth";
import { logofarevet } from "../icons/icon";
import { apiRequest } from "../../api/auth_api";
import "./sidebarNav.scss";

const SIDEBAR_WIDTH = "220px";

/** Group order + labels must match `item.items` for sub_admin filtering. */
const MENU_SECTION_CONFIG = [
  { heading: "Overview", itemLabels: ["My Work", "Closed Cases", "Dashboard"] },
  { heading: "Partners", itemLabels: ["Partner Management", "Intelligence Reports"] },
  {
    heading: "Users & roles",
    itemLabels: ["Individual Users", "Vets", "Vet Pro", "Sub Admin"],
  },
  {
    heading: "Business & services",
    itemLabels: [
      "Services List",
      "Services",
      "Business",
      "Claim Business",
      "Reported Cost",
    ],
  },
  {
    heading: "Content & scheduling",
    itemLabels: [
      "Application",
      "Education Articles",
      "Medication",
      // "FareVet Concierge",
      "Appointments",
    ],
  },
  {
    heading: "Offers & coverage",
    itemLabels: ["Deals", "Pet Insurance", "Vet Bills"],
  },
  {
    heading: "Community",
    itemLabels: ["Community", "Community Reports", "Community Messages", "Emergency"],
  },
  {
    heading: "Requests & support",
    itemLabels: [
      "Ask FareVet Chat",
      "Quotes",
      "Callbacks",
      "Reports & Savings",
      "Fund Campaign",
      "Services Budget",
      "FareVet Intelligence Report",
      "Customer Support",
      "Rewards",
    ],
  },
  { heading: "Account", itemLabels: ["Chat", "Change Password"] },
];

function pathMatchesBase(itemPath, pathname) {
  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

/** Submenu link active: optional `search` on subItem; `pathMatch: "exact"` avoids `/medication` matching `/medication/categories`. */
function subMenuItemIsActive(subItem, pathname, locSearch) {
  if (subItem.pathMatch === "exact") {
    if (pathname !== subItem.path) return false;
  } else if (!pathMatchesBase(subItem.path, pathname)) {
    return false;
  }
  const loc = new URLSearchParams(
    locSearch && locSearch.startsWith("?")
      ? locSearch.slice(1)
      : locSearch || "",
  );
  if (subItem.search) {
    const raw = subItem.search.startsWith("?")
      ? subItem.search.slice(1)
      : subItem.search;
    const want = new URLSearchParams(raw);
    for (const [k, v] of want) {
      if (loc.get(k) !== v) return false;
    }
    return true;
  }
  return true;
}

function buildGroupedSections(menuItemsFlat) {
  if (!menuItemsFlat?.length) return [];
  const byLabel = {};
  menuItemsFlat.forEach((item) => {
    byLabel[item.items] = item;
  });
  return MENU_SECTION_CONFIG.map(({ heading, itemLabels }) => ({
    heading,
    items: itemLabels.map((label) => byLabel[label]).filter(Boolean),
  })).filter((section) => section.items.length > 0);
}

function SidebarCountBadge({ count }) {
  const value = parseInt(count, 10) || 0;
  if (value <= 0) return null;
  const displayCount = value > 99 ? "99+" : value;
  return (
    <div
      className="plusJakara_medium text_white shrink-0 rounded-full"
      style={{
        zIndex: 99,
        fontSize: "10px",
        backgroundColor: "#e74c3c",
        padding: value > 99 ? "2px 5px" : value < 10 ? "1px 6px" : "1px 5px",
        lineHeight: 1.3,
      }}
    >
      {displayCount}
    </div>
  );
}

function getSidebarBadgeCount(unseenCounts, apiKey) {
  if (!apiKey || !unseenCounts) return 0;
  return parseInt(unseenCounts[apiKey], 10) || 0;
}

/** Open cases assigned to the logged-in staff member (chats, quotes, callbacks). */
function MyWorkCounter() {
  const { items } = useWorkItems({ includeQuotes: true });
  const count = countMine(items, getCurrentStaff().id);
  return <span className="cn-nav-counter">{count}</span>;
}

/** Unread Ask FareVet chats / new callback requests for the logged-in staff member. */
function InboxCounter({ kind }) {
  const { unreadMessages, newCallbacks } = useInboxAlerts();
  const count = kind === "askChat" ? unreadMessages : newCallbacks.length;
  return <SidebarCountBadge count={count} />;
}

/** Sidebar footer photo (or initials) for the logged-in staff member. */
function StaffFooterAvatar() {
  const me = useCurrentStaff();
  return <StaffAvatar staff={me} size={36} />;
}

/** Sidebar footer name: real name from the admin table when login data has none. */
function StaffFooterName({ fallback }) {
  const me = useCurrentStaff();
  return <>{me.name || fallback}</>;
}

/** Active-state override for items that share a path (My Work vs Closed Cases). */
function isItemActive(item, location, isChildPath) {
  if (typeof item.isActive === "function") return item.isActive(location);
  return isChildPath(item.path, location.pathname);
}

function SidebarNavIcon({ Icon, active, subtle }) {
  const cls = subtle
    ? `sidebar-farevet-icon ${active ? "text_primary" : "text_secondary"}`
    : `sidebar-farevet-icon ${active ? "text-white" : "text_primary"}`;
  return <Icon className={cls} aria-hidden />;
}

function renderMenuRow(
  item,
  _sectionItemIndex,
  location,
  handleLinkClick,
  isChildPath,
  unseenCounts,
  tableToApiKeyMap,
) {
  const key = item.path || `sub-${item.items}`;
  if (item.subItems) {
    const subMenuActive = item.subItems.some((subItem) =>
      subMenuItemIsActive(subItem, location.pathname, location.search),
    );
    let subMenuBadgeCount = 0;
    if (item.badge && item.tableName) {
      const apiKey = tableToApiKeyMap[item.tableName];
      subMenuBadgeCount = getSidebarBadgeCount(unseenCounts, apiKey);
    }
    return (
      <Fragment key={key}>
        <SubMenu
          label={
            <div className="flex w-full items-center justify-between gap-1.5">
              <span className="inter_semibold sidebar-farevet-item-label">
                {item.items}
              </span>
              <SidebarCountBadge count={subMenuBadgeCount} />
            </div>
          }
          icon={<SidebarNavIcon Icon={item.Icon} active={subMenuActive} />}
          className="inter_semibold mb-0.5 rounded-lg sidebar-farevet-submenu-root"
        >
          {item.subItems.map((subItem, j) => {
            const subActive = subMenuItemIsActive(
              subItem,
              location.pathname,
              location.search,
            );
            const subBadgeCount = getSidebarBadgeCount(
              unseenCounts,
              subItem.badgeKey,
            );
            const linkTo = subItem.search
              ? {
                pathname: subItem.path,
                search: subItem.search.startsWith("?")
                  ? subItem.search
                  : `?${subItem.search}`,
              }
              : subItem.path;
            return (
              <MenuItem
                key={`${key}-${j}`}
                component={<Link to={linkTo} />}
                onClick={() =>
                  handleLinkClick(
                    `${key}-${j}`,
                    subItem.path,
                    subItem.tableName ||
                      (subItem.badgeKey ? item.tableName : undefined),
                  )
                }
                className={`inter_semibold mb-0.5 rounded-lg ${subActive
                  ? "sidebar-farevet-item-active bg_primary text_white"
                  : "text_secondary"
                  }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="inter_semibold sidebar-farevet-item-label">
                    {subItem.label}
                  </span>
                  <SidebarCountBadge count={subBadgeCount} />
                </div>
              </MenuItem>
            );
          })}
        </SubMenu>
      </Fragment>
    );
  }

  const active = isItemActive(item, location, isChildPath);
  const target = item.search ? `${item.path}${item.search}` : item.path;
  return (
    <MenuItem
      key={item.search ? `${key}${item.search}` : key}
      component={<Link to={target} />}
      onClick={() =>
        handleLinkClick(item.path || item.items, target, item.tableName)
      }
      className={`inter_semibold mb-0.5 rounded-lg ${active
        ? "sidebar-farevet-item-active bg_primary text_white"
        : "text_secondary"
        }`}
    >
      <div className="flex w-full items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <SidebarNavIcon Icon={item.Icon} active={active} />
          <span className="inter_semibold sidebar-farevet-item-label truncate">
            {item.items}
          </span>
        </div>
        {item.counter === "myWork" ? <MyWorkCounter /> : null}
        {item.counter === "askChat" || item.counter === "callbacks" ? (
          <InboxCounter kind={item.counter} />
        ) : null}
        {item.hint ? <span className="cn-nav-hint">{item.hint}</span> : null}
        {item.badge &&
          item.items !== "Chat" &&
          (() => {
            const apiKey = item.tableName
              ? tableToApiKeyMap[item.tableName]
              : "";
            const count = getSidebarBadgeCount(unseenCounts, apiKey);
            return <SidebarCountBadge count={count} />;
          })()}
      </div>
    </MenuItem>
  );
}

const SidebarMenu = ({ children, setToggled, toggled, setBroken }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [show, setShow] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const isLogin = useAuth();
  const user_type = window.localStorage.getItem("user_type");
  const adminData = getStoredAdmin();

  const profileName =
    user_type === "vet"
      ? adminData.name || adminData.first_name || "Vet"
      : getCurrentStaff(adminData).name;
  const profileEmail = adminData.email || "admin@farevet.com";

  const role = getAdminRole(adminData, user_type);
  const displayRole =
    role === ROLE_VET ? adminData?.profession || "Vet" : getRoleLabel(role, adminData);

  const handleLogout = () => {
    window.localStorage.removeItem("isLogin_farevet_admin");
    message.error("Logout Successful!");
    navigate("/login");
  };

  const [unseenCounts, setUnseenCounts] = useState({});
  const intervalRef = useRef(null);
  const lastMarkedPathRef = useRef("");
  const isLoadingRef = useRef(false);
  const markingTablesRef = useRef(new Set());

  const routeToTableMap = {
    "/fund_campaign": "fund_campaign",
    "/pet_services_budget": "services_budget",
    "/messge-community": "community_message_answers",
    "/quotes": "quotes",
    "/support": "support",
    "/appointments": "orders",
    "/claim-business": "claim_business",
    "/community-reports": "community_report",
    "/emergency": "emergancy_assitant",
    "/reward/redemptions": "redemptions",
  };

  const tableToApiKeyMap = {
    quotes: "quotes_count",
    fund_campaign: "fund_campaign_count",
    services_budget: "service_budget_count",
    support: "support_count",
    redemptions: "redemptions_total_count",
    orders: "appointments_count",
    claim_business: "claim_business_count",
    community_report: "community_reports_count",
    community_message_answers: "community_messages_count",
    emergancy_assitant: "emergency_count",
  };

  const resolveTableForPath = (pathname) => {
    if (!pathname) return null;
    if (routeToTableMap[pathname]) return routeToTableMap[pathname];
    if (pathname.startsWith("/reward/redemptions")) return "redemptions";
    if (pathname.startsWith("/appointments")) return "orders";
    if (pathname.startsWith("/quotes")) return "quotes";
    if (pathname.startsWith("/support")) return "support";
    if (pathname.startsWith("/claim-business")) return "claim_business";
    if (pathname.startsWith("/community-reports")) return "community_report";
    if (pathname.startsWith("/emergency")) return "emergancy_assitant";
    if (pathname.startsWith("/fund_campaign")) return "fund_campaign";
    if (pathname.startsWith("/pet_services_budget")) return "services_budget";
    if (pathname.startsWith("/messge-community")) return "community_message_answers";
    return null;
  };

  const clearBadgeLocally = (tableName) => {
    const apiKey = tableToApiKeyMap[tableName];
    if (!apiKey) return;
    setUnseenCounts((prev) => {
      const next = { ...prev, [apiKey]: 0 };
      if (tableName === "redemptions") {
        next.unseen_redemptions_count = 0;
        next.unseen_messages_count = 0;
        next.redemptions_total_count = 0;
      }
      return next;
    });
  };

  const fetchUnseenCounts = async () => {
    if (isLoadingRef.current) return;

    isLoadingRef.current = true;
    try {
      const sidebarBody = new FormData();
      sidebarBody.append("type", "get_unseen_sidebar");
      const sidebarResult = await apiRequest({ body: sidebarBody });

      const redemptionBody = new FormData();
      redemptionBody.append("type", "admin_redemption_unseen");
      redemptionBody.append("admin_id", 0);
      redemptionBody.append("limit", 50);
      redemptionBody.append("include_list", 0);
      const redemptionResult = await apiRequest({ body: redemptionBody });

      const sidebarPayload =
        sidebarResult?.data &&
        typeof sidebarResult.data === "object" &&
        !Array.isArray(sidebarResult.data)
          ? { ...sidebarResult, ...sidebarResult.data }
          : sidebarResult || {};

      const redemptionData = redemptionResult?.data || redemptionResult || {};
      const unseenRedemptionsCount = parseInt(
        redemptionData?.unseen_redemptions_count ??
          redemptionData?.unseen_redemptions ??
          redemptionData?.unseen_count ??
          0,
        10,
      ) || 0;
      const unseenMessagesCount =
        parseInt(
          redemptionData?.unseen_messages_count ??
            redemptionData?.unseen_messages ??
            0,
          10,
        ) || 0;

      const nextCounts = {
        ...sidebarPayload,
        unseen_redemptions_count: unseenRedemptionsCount,
        unseen_messages_count: unseenMessagesCount,
        redemptions_total_count: unseenRedemptionsCount + unseenMessagesCount,
      };

      setUnseenCounts(nextCounts);
    } catch (error) {
      // minimal handling
    } finally {
      isLoadingRef.current = false;
    }
  };

  const updateUnseen = async (tableName) => {
    if (!tableName || markingTablesRef.current.has(tableName)) return;
    markingTablesRef.current.add(tableName);
    clearBadgeLocally(tableName);
    try {
      if (tableName === "redemptions") {
        const body = new FormData();
        body.append("type", "admin_redemption_unseen");
        body.append("action", "mark_all_seen");
        body.append("admin_id", 0);
        await apiRequest({ body });
      } else {
        const body = new FormData();
        body.append("type", "update_unseen");
        body.append("table_name", tableName);
        await apiRequest({ body });
      }
      setTimeout(() => {
        fetchUnseenCounts();
      }, 400);
    } catch (error) {
      // minimal handling
    } finally {
      markingTablesRef.current.delete(tableName);
    }
  };

  useEffect(() => {
    if (isLogin) {
      fetchUnseenCounts();
      intervalRef.current = setInterval(() => {
        if (!isLoadingRef.current) {
          fetchUnseenCounts();
        }
      }, 10000);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, [isLogin]);

  useEffect(() => {
    if (!isLogin) return;
    const currentPath = location.pathname;
    const tableName = resolveTableForPath(currentPath);
    if (tableName && lastMarkedPathRef.current !== currentPath) {
      lastMarkedPathRef.current = currentPath;
      updateUnseen(tableName);
    }
  }, [location.pathname, isLogin]);

  const menuItems2 = [
    {
      badge: false,
      Icon: HiOutlineClipboardDocumentList,
      items: "My Work",
      path: "/my-work",
      counter: "myWork",
      isActive: (loc) =>
        loc.pathname === "/my-work" &&
        new URLSearchParams(loc.search).get("filter") !== "Closed",
    },
    {
      badge: false,
      Icon: HiOutlineArchiveBox,
      items: "Closed Cases",
      path: "/my-work",
      search: "?filter=Closed",
      isActive: (loc) =>
        loc.pathname === "/my-work" &&
        new URLSearchParams(loc.search).get("filter") === "Closed",
    },
    {
      badge: false,
      Icon: HiOutlineSquares2X2,
      items: "Dashboard",
      path: "/dashboard",
    },
    {
      badge: false,
      Icon: HiOutlineChatBubbleLeftEllipsis,
      items: "Ask FareVet Chat",
      path: "/ask-farevet-chat",
      counter: "askChat",
    },
    {
      badge: false,
      Icon: HiOutlinePhone,
      items: "Callbacks",
      path: "/callbacks",
      counter: "callbacks",
    },
    {
      badge: false,
      Icon: HiOutlineChartPie,
      items: "Reports & Savings",
      path: "/reports-savings",
    },
    {
      badge: false,
      Icon: HiOutlineBriefcase,
      items: "Partner Management",
      path: "/partners",
    },
    {
      badge: false,
      Icon: HiOutlineDocumentText,
      items: "Intelligence Reports",
      path: "/reports",
    },
    {
      badge: false,
      Icon: HiOutlineUsers,
      items: "Individual Users",
      path: "/individual-users",
    },
    {
      badge: false,
      Icon: HiOutlineUserGroup,
      items: "Vets",
      path: "/vets",
    },
    {
      badge: false,
      Icon: HiOutlineStar,
      items: "Vet Pro",
      path: "/vet-pro",
    },
    {
      badge: false,
      Icon: HiOutlineQueueList,
      items: "Services List",
      path: "/service-names",
    },
    {
      badge: false,
      Icon: HiOutlineCog6Tooth,
      items: "Services",
      path: "/services",
    },
    {
      badge: false,
      Icon: HiOutlineBuildingOffice2,
      items: "Business",
      path: "/business",
    },
    {
      badge: true,
      Icon: HiOutlineMapPin,
      items: "Claim Business",
      path: "/claim-business",
      tableName: "claim_business",
    },
    {
      badge: false,
      Icon: HiOutlinePresentationChartBar,
      items: "Reported Cost",
      path: "/reported-cost",
    },
    {
      badge: false,
      Icon: HiOutlineShieldCheck,
      items: "Sub Admin",
      path: "/sub-admin",
    },
    {
      badge: false,
      Icon: HiOutlineClipboardDocumentCheck,
      items: "Application",
      path: "/application",
    },
    {
      badge: false,
      Icon: HiOutlineBookOpen,
      items: "Education Articles",
      path: "/education-articles",
    },
    {
      badge: false,
      Icon: HiOutlineBeaker,
      items: "Medication",
      path: null,
      subItems: [
        {
          label: "Medication database",
          path: "/medication",
          pathMatch: "exact",
        },
        { label: "Categories", path: "/medication/categories" },
      ],
    },
    // {
    //   badge: false,
    //   Icon: HiOutlineCalendarDays,
    //   items: "FareVet Concierge",
    //   path: "/concierge-requests",
    // },
    {
      badge: true,
      Icon: HiOutlineCalendarDays,
      items: "Appointments",
      path: "/appointments",
      tableName: "orders",
    },
    {
      badge: false,
      Icon: HiOutlineTag,
      items: "Deals",
      path: "/deals",
    },
    {
      badge: false,
      Icon: HiOutlineReceiptPercent,
      items: "Pet Insurance",
      path: "/pet-insurance",
    },
    {
      Icon: HiOutlineCreditCard,
      items: "Vet Bills",
      path: null,
      subItems: [
        { label: "Charity", path: "/vet-bills/charity" },
        { label: "Financing", path: "/vet-bills/financing" },
        { label: "Clinics", path: "/vet-bills/clinics" },
      ],
    },
    {
      badge: false,
      Icon: HiOutlineGlobeAlt,
      items: "Community",
      path: "/community",
    },
    {
      badge: true,
      Icon: HiOutlineFlag,
      items: "Community Reports",
      path: "/community-reports",
      tableName: "community_report",
    },
    {
      badge: true,
      Icon: HiOutlineChatBubbleLeftRight,
      items: "Community Messages",
      path: "/messge-community",
      tableName: "community_message_answers",
    },
    {
      badge: true,
      Icon: HiOutlineExclamationTriangle,
      items: "Emergency",
      path: "/emergency",
      tableName: "emergancy_assitant",
    },
    {
      badge: true,
      Icon: HiOutlineDocumentText,
      items: "Quotes",
      path: "/quotes",
      tableName: "quotes",
      hint: "Concierge",
    },
    {
      badge: true,
      Icon: HiOutlineArrowTrendingUp,
      items: "Fund Campaign",
      path: "/fund_campaign",
      tableName: "fund_campaign",
    },
    {
      badge: true,
      Icon: HiOutlineChartBar,
      items: "Services Budget",
      path: "/pet_services_budget",
      tableName: "services_budget",
    },
    {
      badge: false,
      Icon: HiOutlinePresentationChartLine,
      items: "FareVet Intelligence Report",
      path: "/farevet-intelligence",
    },
    {
      badge: true,
      Icon: HiOutlineQuestionMarkCircle,
      items: "Customer Support",
      path: "/support",
      tableName: "support",
    },
    {
      badge: true,
      Icon: HiOutlineStar,
      items: "Rewards",
      path: null,
      tableName: "redemptions",
      subItems: [
        {
          label: "Reward Points",
          path: "/reward/points-leaderboard",
          pathMatch: "exact",
        },
        {
          label: "Reward Items",
          path: "/reward/items",
          pathMatch: "exact",
        },
        {
          label: "Redemptions",
          path: "/reward/redemptions",
          badgeKey: "redemptions_total_count",
          tableName: "redemptions",
        },
      ],
    },
    {
      badge: false,
      Icon: HiOutlineChatBubbleOvalLeftEllipsis,
      items: "Chat",
      path: "/chat",
    },
    {
      badge: false,
      Icon: HiOutlineLockClosed,
      items: "Change Password",
      path: "/change-password",
    },
  ];

  // Role resolution lives in lib/adminPermissions. Only "main" gets the full
  // menu; every other admin_type (sub_admin, care navigator, or unknown) is
  // limited to its permitted pages — there is no fallthrough to the full menu.
  let menuItems;
  if (role === ROLE_MAIN) {
    menuItems = menuItems2;
  } else if (role !== ROLE_VET) {
    const allowedPages = getAllowedPages(adminData, role) || [];
    menuItems = menuItems2.filter((item) => {
      if (allowedPages.includes(item.items)) return true;
      return (item.subItems || []).some((subItem) =>
        allowedPages.includes(subItem.label),
      );
    });
  } else {
    menuItems = [
      {
        badge: false,
        Icon: HiOutlineUserCircle,
        items: "Profile",
        path: "/profile",
      },
      {
        badge: false,
        Icon: HiOutlineChatBubbleOvalLeftEllipsis,
        items: "Chat",
        path: "/chat",
      },
    ];
  }

  const navSections = useMemo(() => {
    if (!menuItems?.length) return [];
    if (user_type === "vet") {
      return [{ heading: "Account", items: menuItems }];
    }
    return buildGroupedSections(menuItems);
  }, [menuItems, user_type]);

  const handleLinkClick = (itemId, path, tableName) => {
    setToggled(false);
    setShow(false);

    const resolvedTable = tableName || resolveTableForPath(path);
    if (resolvedTable) {
      lastMarkedPathRef.current = path;
      updateUnseen(resolvedTable);
    }

    navigate(path);
  };

  const isChildPath = (parentPath, childPath) => {
    if (!parentPath || !childPath) return false;
    return childPath === parentPath || childPath.startsWith(parentPath + "/");
  };

  return (
    <>
      {isLogin ? (
        <div className="flex h-screen min-h-screen">
          <div
            className="sidebar-farevet h-screen relative shrink-0 bg_white"
            style={{ zIndex: 999 }}
          >
            <Sidebar
              className="sidebar-farevet"
              width={SIDEBAR_WIDTH}
              style={{ height: "100%", zIndex: 999, border: "none" }}
              collapsed={collapsed}
              toggled={toggled}
              backgroundColor="#ffffff"
              onBackdropClick={() => {
                setToggled(false);
                setShow(false);
              }}
              onBreakPoint={setBroken}
              breakPoint="xl"
            >
              <div className="flex flex-col h-full bg-white relative">
                {/* STICKY HEADER */}
                <div className="sidebar-farevet-brand sticky top-0 z-10 bg-white border-b border-gray-100 p-4 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      // Navigators have no Dashboard access; send each role to its home page.
                      navigate(user_type === "vet" ? "/profile" : getDefaultAdminPath(adminData, role));
                    }}
                    className="flex min-w-0 w-full items-center gap-3 rounded-lg text-left transition-opacity hover:opacity-90"
                  >
                    <img
                      src={logofarevet}
                      alt=""
                      className="sidebar-farevet-brand-logo shrink-0 w-8 h-8 rounded-full"
                    />
                    <span className="inter_bold text-xl text_darkprimary truncate">
                      FareVet
                    </span>
                  </button>
                </div>

                {/* SCROLLABLE MENU */}
                <div className="sidebar-farevet-inner scrolbar flex-1 overflow-y-auto pt-2 pb-4">
                  <Menu
                    style={{ width: "100%" }}
                    className="mx-auto flex w-full flex-col px-2"
                  >
                    {navSections.map((section) => (
                      <Fragment key={section.heading}>
                        <p className="sidebar-farevet-section-label">
                          {section.heading}
                        </p>
                        <div className="sidebar-farevet-section-items">
                          {section.items.map((item, idx) =>
                            renderMenuRow(
                              item,
                              idx,
                              location,
                              handleLinkClick,
                              isChildPath,
                              unseenCounts,
                              tableToApiKeyMap,
                            ),
                          )}
                        </div>
                      </Fragment>
                    ))}
                  </Menu>
                </div>

                {/* STICKY FOOTER */}
                <div className="sticky bottom-0 z-10 bg-white border-t border-gray-100 p-1.5 shrink-0">
                  <DropdownMenu as="div" className="relative w-full">
                    <DropdownMenu.Button className="flex w-full items-center justify-between gap-3 rounded-lg p-2 transition-colors hover:bg-gray-50 border-none outline-none">
                      <div className="flex items-center gap-3 min-w-0">
                        {user_type !== "vet" ? <StaffFooterAvatar /> : null}
                        {/* {adminData?.image ? (
                          <img
                            src={`${global.IMAGEURL}/${adminData.image}`}
                            alt="Profile"
                            className="h-10 w-10 shrink-0 rounded-full object-cover border border-gray-200"
                          />
                        ) : (
                          <div className="h-10 w-10 shrink-0 rounded-full bg_primary flex items-center justify-center text-white inter_bold text-lg">
                            {profileName ? profileName.charAt(0).toUpperCase() : "A"}
                          </div>
                        )} */}
                        <div className="flex flex-col items-start min-w-0">
                          <span className="inter_semibold text-sm text-gray-900 truncate w-full text-left">
                            {user_type === "vet" ? profileName : <StaffFooterName fallback={profileName} />}
                          </span>
                          <span className="inter_regular text-xs text-gray-500 truncate w-full text-left">
                            {displayRole}
                          </span>
                        </div>
                      </div>
                      <HiOutlineChevronUpDown className="h-5 w-5 shrink-0 text-gray-400" />
                    </DropdownMenu.Button>

                    <Transition
                      as={Fragment}
                      enter="transition ease-out duration-100"
                      enterFrom="transform opacity-0 scale-95 translate-y-2"
                      enterTo="transform opacity-100 scale-100 translate-y-0"
                      leave="transition ease-in duration-75"
                      leaveFrom="transform opacity-100 scale-100 translate-y-0"
                      leaveTo="transform opacity-0 scale-95 translate-y-2"
                    >
                      <DropdownMenu.Items className="absolute bottom-full left-0 z-20 mb-2 w-full origin-bottom rounded-md bg-white py-1 shadow-lg ring-1 ring-black ring-opacity-5 focus:outline-none">
                        <DropdownMenu.Item>
                          {({ active }) => (
                            <button
                              onClick={handleLogout}
                              className={`flex w-full items-center gap-2 px-4 py-2 text-sm ${active ? "bg-red-50 text-red-600" : "text-gray-700"
                                }`}
                            >
                              <HiOutlineArrowRightOnRectangle className="h-5 w-5" />
                              <span className="inter_semibold">Sign out</span>
                            </button>
                          )}
                        </DropdownMenu.Item>
                      </DropdownMenu.Items>
                    </Transition>
                  </DropdownMenu>
                </div>
              </div>
            </Sidebar>
          </div>
          <main
            className="farevet-admin-main min-w-0 flex-1 overflow-auto w-full"
            style={{ backgroundColor: "#FAFBFC" }}
          >
            {children}
          </main>
        </div>
      ) : (
        children
      )}
    </>
  );
};

export default SidebarMenu;
