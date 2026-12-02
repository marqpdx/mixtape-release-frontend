// src/components/dashboard/group/groupConfig.ts

import { MenuItem } from "@components/dashboard/shared/types";
import { canAccessSection } from "@mixtape/core/config/groupSectionPermissions";
import { isSectionAllowedForGroupType } from "@/config/groupTypeSections";

// Admin/Steward Dashboard - Full feature set
export const GROUP_ADMIN_MENU_ITEMS: MenuItem[] = [
  {
    key: "overview", // This becomes admin-only overview
    label: "Overview",
    icon: "📊",
    subItems: [
      { key: "admin-dashboard", label: "Admin Dashboard" },
      { key: "announcements", label: "Announcements" },
      { key: "stewards-permissions", label: "Stewards & Permission", hidden: false },
      { key: "activity", label: "Recent Activity", hidden: true },
      { key: "analytics", label: "Analytics", hidden: true },
    ]
  },
  {
    key: "members",
    label: "Members",
    icon: "👥",
    subItems: [
      { key: "members-roles", label: "Members" },
      { key: "invitations", label: "Invitations" },
      { key: "coalition-invitations", label: "Coalition Invites" },
      { key: "member-requests", label: "Join Requests", hidden: true },
    ]
  },
  {
    key: "threadworks",
    label: "Threadworks",
    icon: "💬",
    subItems: [
      { key: "threadworks-landing", label: "Discussions" },
    ]
  },
  {
    key: "almanac",
    label: "Almanac",
    icon: "📅",
    subItems: [
      { key: "almanac-landing", label: "Events & Calendar" },
    ]
  },

  {
    key: "lanternmail",
    label: "Lanternmail",
    icon: "✉️",
    subItems: [
      { key: "lanternmail-landing", label: "Lanternmail" },
      { key: "lanternmail-create", label: "Create List" },
      { key: "lanternmail-campaigns", label: "Create Campaign" },
    ]
  },
  {
    key: "broadcasts",
    label: "Broadcasts",
    icon: "📣",
    subItems: [
      { key: "broadcasts", label: "Group Broadcasts" },
    ]
  },


  {
    key: "earthlab",
    label: "EarthLab",
    icon: "🌎",
    subItems: [
      { key: "earthlab-landing", label: "Courses & Lessons" },
      { key: "course-blank-page", label: "✦ Course Blank Page (pilot)" },
    ]
  },
  {
    key: "content",
    label: "Content",
    icon: "📝",
    accentColor: "amber",
    subItems: [
      { key: "writing", label: "Writing", hidden: false },
      { key: "writing-dissolve-surface", label: "✦ Writing Dissolve Surface (pilot)", hidden: false },
      // { key: "create-writing", label: "Write", hidden: false },
      // { key: "threadworks-landing", label: "Threadworks", hidden: false },
      { key: "write", label: "Write", hidden: true },
      { key: "import-document", label: "Import Documents", hidden: false },
      { key: "series-writing", label: "Series Writing ✦", hidden: false },
      { key: "dual-panel-editor", label: "Draft ↔ Dispatch" },
      { key: "editors-desk", label: "Editor's Desk ✦", superuserOnly: true },
      { key: "draft-room", label: "Draft Room", superuserOnly: true },
      { key: "comments", label: "Comments", hidden: true },
      { key: "pinned", label: "Pinned Writing", hidden: true },
      { key: "files", label: "File Management", hidden: true },
      { key: "group-courses", label: "Course Management", hidden: true },
    ]
  },
  {
    key: "collections",
    label: "Collections",
    icon: "📚",
    subItems: [
      { key: "collections-landing", label: "Browse Collections" },
      { key: "collection-detail", label: "Collection Detail", hidden: true },
    ]
  },
  {
    key: "bazaar",
    label: "Bazaar",
    icon: "🏪",
    subItems: [
      { key: "bazaar-products", label: "Products" },
      { key: "bazaar-offerings", label: "Offerings" },
    ]
  },
  {
    key: "initiatives",
    label: "Initiatives",
    icon: "🧠",
    subItems: [
      { key: "initiatives-landing", label: "Initiatives" },
    ]
  },
  {
    key: "workbench",
    label: "Workbench",
    icon: "✂️",
    subItems: [
      { key: "workbench-curation", label: "Curation" },
    ]
  },
  {
    key: "settings",
    label: "Settings",
    icon: "⚙️",
    subItems: [
      { key: "edit-group", label: "Edit Group" },
      { key: "theme-library", label: "Themes" },
      { key: "circles-landing", label: "Circles", hidden: false },
      { key: "circle-create", label: "Create Circle", hidden: false },
      { key: "mill", label: "Grist Mill" },
      { key: "stackroom-landing", label: "Stackroom" },
      { key: "audio-landing", label: "Audio Recordings" },
      { key: "projects", label: "Projects" },
      { key: "permissions", label: "Permissions", hidden: true },
      { key: "integrations", label: "Integrations", hidden: true },
    ]
  }
];

// Member Dashboard - Simplified navigation
export const GROUP_MEMBER_MENU_ITEMS: MenuItem[] = [
  {
    key: "group-home", // This shows the GroupLanding component
    label: "Group Home",
    icon: "🏠",
    subItems: []
  },
  {
    key: "my-activity",
    label: "My Activity",
    icon: "📈",
    subItems: [
      { key: "my-posts", label: "My Posts" },
      { key: "my-files", label: "My Files" },
      { key: "notifications", label: "Notifications" },
    ]
  },
];

// Helper function to get appropriate menu based on role
export function getGroupMenuItems(userRole: string | null): MenuItem[] {
  const adminRoles = ['admin', 'steward'];

  if (adminRoles.includes(userRole || '')) {
    return GROUP_ADMIN_MENU_ITEMS;
  }

  return GROUP_MEMBER_MENU_ITEMS;
}

/**
 * Filter menu items based on user permissions and group type
 * @param menuItems - The menu items to filter
 * @param userRoles - Array of user's roles
 * @param userDecorators - Array of user's decorator codes
 * @param groupType - The group type ('community' or 'circle') - defaults to 'community'
 * @returns Filtered menu items with only accessible sections
 */
export function filterMenuByPermissions(
  menuItems: MenuItem[],
  userRoles: string[],
  userDecorators: string[],
  groupType: string = 'community',
  isSuperuser: boolean = false
): MenuItem[] {
  return menuItems
    .map(item => {
      // Filter subItems based on permissions and group type
      const filteredSubItems = item.subItems
        ?.filter(subItem => {
          // Hidden items are kept so programmatic navigation (e.g. collection-detail) still
          // resolves correctly in DashboardLayout. Display suppression is handled there via
          // isMenuItemVisible, which already checks item.hidden.

          // Superuser-only items are hidden from the nav for non-superusers but remain
          // navigable programmatically (e.g. navigating to the editor from writing list).
          if (subItem.superuserOnly && !isSuperuser) {
            return false;
          }

          // Check if section is allowed for this group type
          if (!subItem.hidden && !isSectionAllowedForGroupType(subItem.key, groupType)) {
            return false;
          }

          // Check if user has access to this section (skip check for hidden nav-only items)
          if (!subItem.hidden && !canAccessSection(subItem.key, userRoles, userDecorators)) {
            return false;
          }

          return true;
        });

      // If this is a parent item with subItems, only include if it has accessible children
      if (item.subItems && item.subItems.length > 0) {
        if (!filteredSubItems || filteredSubItems.length === 0) {
          return null; // No accessible subItems, hide parent
        }
        return {
          ...item,
          subItems: filteredSubItems,
        };
      }

      // For items without subItems, check direct access
      return canAccessSection(item.key, userRoles, userDecorators) ? item : null;
    })
    .filter((item): item is MenuItem => item !== null);
}

/**
 * Get filtered menu items based on user role, permissions, and group type
 * @param userRole - User's primary role (for determining base menu)
 * @param userRoles - Array of all user's roles
 * @param userDecorators - Array of user's decorator codes
 * @param groupType - The group type ('community' or 'circle') - defaults to 'community'
 * @returns Filtered menu items
 */
export function getFilteredGroupMenuItems(
  userRole: string | null,
  userRoles: string[] = [],
  userDecorators: string[] = [],
  groupType: string = 'community',
  isSuperuser: boolean = false
): MenuItem[] {
  const baseMenu = getGroupMenuItems(userRole);

  // If user is admin or steward, filter the admin menu by permissions and group type
  if (['admin', 'steward'].includes(userRole || '')) {
    return filterMenuByPermissions(baseMenu, userRoles, userDecorators, groupType, isSuperuser);
  }

  // Regular members get the member menu as-is
  return baseMenu;
}
