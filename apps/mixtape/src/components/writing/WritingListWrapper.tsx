// apps/mixtape/src/components/writing/WritingListWrapper.tsx
/**
 * Generic list view for writing content (published + drafts)
 * Works with both Group and Member sponsors
 * Replaces GroupWritingMainWorkArea with sponsor-agnostic version
 */

"use client";

import {
  Box,
  Heading,
  Text,
  HStack,
  VStack,
  Badge,
  Input,
  Tabs,
  Avatar,
  Accordion,
  Wrap,
  WrapItem,
  Button,
  Select,
  Portal,
  createListCollection,
} from "@chakra-ui/react";
import {
  DialogRoot,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogFooter,
  DialogCloseTrigger,
} from "@components/ui/dialog";
import { Tooltip } from "@components/ui/tooltip";
import { useCallback, useState, useEffect, useMemo } from "react";
import {
  IconSearch,
  IconClock,
  IconEdit,
  IconArticle,
  IconArchive,
  IconArchiveOff,
  IconFileText,
  IconUsersGroup,
  IconUser,
  IconTrash,
  IconMapPin,
  IconBook2,
  IconFolder,
} from "@tabler/icons-react";
import { DraftFilterToolbar } from "./DraftFilterToolbar";
import { SeriesGroupView } from "./SeriesGroupView";
import { PromotionDialog } from "@components/living-book/PromotionDialog";
import { useColorModeValue } from "@components/ui/color-mode";
import UniversalDataTable from "@components/common/UniversalDataTable";
import { formatDistanceToNow } from "date-fns";
import { useWriting, useWritingMutations } from "@hooks/useWriting";
import { useGroupWelcomePin, useUserGroups } from "@mixtape/api/hooks/groups/useGroups";
import { fetchAnonymousMemberWriting, publicWritingPath } from "@mixtape/api/clients/public/publicApi";
import { FlattenedPlacement, WorkingDocument } from "@mixtape/core/types/writingTypes";
import { getBestEmblemUrl } from "@mixtape/core/types/emblemTypes";
import { postsColumns } from "../groups/tabs/columns/postsColumns";
import Image from "next/image";
import { useAuth } from "@/lib/auth/AuthContext";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as writingApi from "@mixtape/api/clients/writing/writingApi";
import type { WritingSeries, WritingCategoryWithMeta } from "@mixtape/core/types/writingTypes";
import type { IssueGrouping } from "@mixtape/core/types/writingTypes";
import { listIssueGrouping } from "@mixtape/api/clients/writing/issueBoardApi";
import { useGroupPermissions } from "@mixtape/api/hooks/groups/useGroupSectionPermissions";
import { ScreencastCaptureButton } from "@components/MediaCapture/ScreencastCaptureButton";
// import { postsColumns } from "@components/groups/writing/tabs/columns/postsColumns";

type ProseMirrorNode = {
  type?: string;
  text?: string;
  content?: ProseMirrorNode[];
};

type ProseMirrorDoc = {
  content?: ProseMirrorNode[];
};

type CollaboratorUser = {
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
};

type Collaborator = {
  id: number | string;
  role?: string;
  user: CollaboratorUser;
};

type GroupingMode = "by-list" | "by-tag" | "by-where" | "by-series" | "by-category" | "by-issue";

// Extract text from ProseMirror JSON. Exported (with the excerpt helper
// below) for reuse by WritingReception (decisions/writing-surface-adr) —
// reuse-don't-fork rather than a second copy.
export function extractTextFromProseMirror(bodyJson: ProseMirrorDoc | null): string {
  if (!bodyJson?.content) return "";

  const extractText = (node: ProseMirrorNode): string => {
    if (node.type === "text") {
      return node.text || "";
    }

    if (node.content && Array.isArray(node.content)) {
      return node.content.map(extractText).join(" ");
    }

    return "";
  };

  return bodyJson.content.map(extractText).join(" ").trim();
}

// Truncated display excerpt, built on the extractor above.
export function extractDisplayTextFromProseMirror(bodyJson: ProseMirrorDoc | null): string {
  const fullText = extractTextFromProseMirror(bodyJson);
  return fullText.length > 150 ? fullText.substring(0, 150) + "..." : fullText;
}

// Exported for reuse by WritingReception (decisions/writing-surface-adr) —
// reuse-don't-fork rather than a second copy of this grouping logic.
export function groupItemsByIssue<T>(items: T[], issues: IssueGrouping[], pieceId: (item: T) => string) {
  const byPiece = new Map<string, T[]>();
  for (const item of items) {
    const id = pieceId(item);
    const matches = byPiece.get(id) ?? [];
    matches.push(item);
    byPiece.set(id, matches);
  }
  const assigned = new Set<string>();
  const groups = issues.map((issue) => {
    const orderedItems = issue.piece_ids.flatMap((id) => byPiece.get(id) ?? []);
    issue.piece_ids.forEach((id) => {
      if (byPiece.has(id)) assigned.add(id);
    });
    return { issue, items: orderedItems };
  }).filter((group) => group.items.length > 0);
  return { groups, unassigned: items.filter((item) => !assigned.has(pieceId(item))) };
}

interface SponsorConfig {
  type: 'group' | 'member';
  id?: string;
  slug: string;
  displayName?: string;
}

interface WritingListWrapperProps {
  sponsor: SponsorConfig;
  canCreatePost?: boolean;
  canManagePosts?: boolean;
  onNavigateToEditor: (pieceSlug?: string) => void;
  onNavigateToDetail: (piece: { id: string; slug: string }) => void;
}

/**
 * Generic writing list component
 *
 * @example
 * // For a group
 * <WritingListWrapper
 *   sponsor={{ type: 'group', slug: 'my-group', displayName: 'My Group' }}
 *   canCreatePost={true}
 *   canManagePosts={isAdmin}
 *   onNavigateToEditor={(slug) => router.push(`/groups/my-group/writing/edit/${slug || 'new'}`)}
 *   onNavigateToDetail={({ slug }) => router.push(`/groups/my-group/writing/${slug}`)}
 * />
 *
 * // For a member
 * <WritingListWrapper
 *   sponsor={{ type: 'member', slug: 'username', displayName: 'John Doe' }}
 *   canCreatePost={true}
 *   canManagePosts={true}
 *   onNavigateToEditor={(slug) => router.push(`/writing/edit/${slug || 'new'}`)}
 *   onNavigateToDetail={({ slug }) => router.push(`/writing/${slug}`)}
 * />
 */
export default function WritingListWrapper({
  sponsor,
  canCreatePost = true,
  canManagePosts = false,
  onNavigateToEditor,
  onNavigateToDetail,
}: WritingListWrapperProps) {
  const [searchFilter, setSearchFilter] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  useEffect(() => {
    const timeout = window.setTimeout(() => setDraftSearch(searchFilter.trim()), 250);
    return () => window.clearTimeout(timeout);
  }, [searchFilter]);
  const [activeTab, setActiveTab] = useState("published");
  const [groupingMode, setGroupingMode] = useState<GroupingMode>("by-list");
  const [categorySortMode, setCategorySortMode] = useState<"updated" | "alpha">("updated");

  // Record privilege — evaluated after `user` is declared below.
  // A dedicated can__RecordMedia decorator can replace can__ManageWriting when the
  // permission system is extended.
  const groupPerms = useGroupPermissions(
    sponsor.type === "group" ? sponsor.slug : ""
  );
  const [dateSortOrder, setDateSortOrder] = useState<"desc" | "asc">("desc");
  const [dateSortField, setDateSortField] = useState<"recent" | "created">("recent");
  const [promotingPiece, setPromotingPiece] = useState<{ slug: string; title: string } | null>(null);
  const [deletingDraft, setDeletingDraft] = useState<WorkingDocument | null>(null);
  // null = not yet loaded from storage (use default); string[] = explicit user state
  const [pubTagAcc, setPubTagAcc] = useState<string[] | null>(null);
  const [pubWhereAcc, setPubWhereAcc] = useState<string[] | null>(null);
  const [draftTagAcc, setDraftTagAcc] = useState<string[] | null>(null);
  const [draftWhereAcc, setDraftWhereAcc] = useState<string[] | null>(null);
  const [pubIssueAcc, setPubIssueAcc] = useState<string[] | null>(null);
  const [draftIssueAcc, setDraftIssueAcc] = useState<string[] | null>(null);
  const issueAccStorageKey = `writing_acc_issue:${sponsor.type}:${sponsor.slug}`;
  useEffect(() => {
    const loadIssues = (tab: "published" | "drafts") => {
      try {
        const saved = window.localStorage.getItem(`${issueAccStorageKey}:${tab}`);
        const value: unknown = saved === null ? null : JSON.parse(saved);
        return Array.isArray(value) && value.every(item => typeof item === "string") ? value : null;
      } catch { return null; }
    };
    setPubIssueAcc(loadIssues("published"));
    setDraftIssueAcc(loadIssues("drafts"));
  }, [issueAccStorageKey]);
  // Phase A: left-rail series filter (undefined=all, null=unassigned, string=seriesId)
  const [selectedSeriesKey, setSelectedSeriesKey] = useState<string | null | undefined>(undefined);
  const { user } = useAuth();
  const canRecord =
    !!user?.is_superuser ||
    (sponsor.type === "group" &&
      (groupPerms.isAdmin || groupPerms.hasDecorator("can__ManageWriting")));
  const queryClient = useQueryClient();

  // Fetch series list for the rail + assignment dropdowns (group or member)
  const { data: seriesList = [] } = useQuery<WritingSeries[]>({
    queryKey: ['writing', 'series', sponsor.type, sponsor.slug],
    queryFn: () => writingApi.fetchWritingSeries(sponsor.slug, sponsor.type),
    enabled: groupingMode === 'by-series',
  });

  // Fetch sponsor categories for folder view
  const { data: sponsorCategories = [] } = useQuery<WritingCategoryWithMeta[]>({
    queryKey: ['writing', 'categories', sponsor.type, sponsor.slug],
    queryFn: () => writingApi.fetchSponsorCategories(sponsor.type, sponsor.slug),
    enabled: groupingMode === 'by-category',
  });

  const {
    data: issueGrouping = [],
    isLoading: issuesLoading,
    error: issuesError,
  } = useQuery<IssueGrouping[]>({
    queryKey: ["writing", "issues", "grouping", sponsor.type, sponsor.slug],
    queryFn: () => listIssueGrouping(sponsor),
    enabled: groupingMode === "by-issue" && !!sponsor.slug,
  });

  // Load persisted tab from localStorage on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedTab = window.localStorage.getItem("writing_active_tab");
      if (savedTab && (savedTab === "published" || savedTab === "drafts")) {
        setActiveTab(savedTab);
      }
      const savedGroupByTags = window.localStorage.getItem("writing_group_by_tags");
      if (savedGroupByTags === "true") {
        setGroupingMode("by-tag");
      }
      const savedDateSortOrder = window.localStorage.getItem("writing_date_sort_order");
      if (savedDateSortOrder === "asc" || savedDateSortOrder === "desc") {
        setDateSortOrder(savedDateSortOrder);
      }
      const savedDateSortField = window.localStorage.getItem("writing_date_sort_field");
      if (savedDateSortField === "recent" || savedDateSortField === "created") {
        setDateSortField(savedDateSortField);
      }
      const savedGroupingMode = window.localStorage.getItem("writing_group_mode");
      const validModes: GroupingMode[] = ["by-list", "by-tag", "by-where", "by-series", "by-category", "by-issue"];
      if (validModes.includes(savedGroupingMode as GroupingMode)) {
        setGroupingMode(savedGroupingMode as GroupingMode);
      }
      const loadAcc = (key: string) => {
        const v = window.localStorage.getItem(key);
        return v ? JSON.parse(v) as string[] : null;
      };
      setPubTagAcc(loadAcc("writing_acc_pub_tag"));
      setPubWhereAcc(loadAcc("writing_acc_pub_where"));
      setDraftTagAcc(loadAcc("writing_acc_draft_tag"));
      setDraftWhereAcc(loadAcc("writing_acc_draft_where"));
    } catch (error) {
      console.warn("Failed to load saved writing tab:", error);
    }
  }, []);

  const saveAcc = useCallback((key: string, value: string[]) => {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  }, []);

  // Save tab to localStorage when it changes
  const handleTabChange = useCallback((value: string) => {
    setActiveTab(value);
    if (value !== "archived" && typeof window !== "undefined") {
      try {
        window.localStorage.setItem("writing_active_tab", value);
      } catch (error) {
        console.warn("Failed to save writing tab:", error);
      }
    }
  }, []);

  const handleGroupingModeChange = useCallback((mode: GroupingMode) => {
    setGroupingMode(mode);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("writing_group_mode", mode);
      } catch (error) {
        console.warn("Failed to save group mode:", error);
      }
    }
  }, []);

  const handleDateSortOrderToggle = useCallback(() => {
    const nextOrder = dateSortOrder === "desc" ? "asc" : "desc";
    setDateSortOrder(nextOrder);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("writing_date_sort_order", nextOrder);
      } catch (error) {
        console.warn("Failed to save date sort order:", error);
      }
    }
  }, [dateSortOrder]);

  const handleDateSortFieldToggle = useCallback(() => {
    const nextField = dateSortField === "recent" ? "created" : "recent";
    setDateSortField(nextField);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem("writing_date_sort_field", nextField);
      } catch (error) {
        console.warn("Failed to save date sort field:", error);
      }
    }
  }, [dateSortField]);

  const textSecondary = useColorModeValue("gray.600", "gray.300");
  const badgeBg = useColorModeValue("green.50", "green.900");
  const badgeColor = useColorModeValue("green.700", "green.300");

  // Use the generic hook with show filter support
  const {
    placements,
    drafts,
    isLoading: placementsLoading,
    draftsLoading: draftQueryLoading,
    draftsError,
    error: placementsError,
    showSolo,
    showCollab,
    setShowSolo,
    setShowCollab,
    refetch,
  } = useWriting(sponsor.type, sponsor.slug, activeTab === "drafts" ? draftSearch : "");
  const draftsLoading = draftQueryLoading || (activeTab === "drafts" && draftSearch !== searchFilter.trim());
  const { deleteDraft, archivePiece, restorePiece } = useWritingMutations(sponsor.type, sponsor.slug);

  // Archived drafts are fetched only while their tab is open.
  const {
    data: archived,
    isLoading: archivedLoading,
    error: archivedError,
    refetch: refetchArchived,
  } = useQuery<WorkingDocument[]>({
    queryKey: ["writing", "archived", sponsor.type, sponsor.slug, draftSearch],
    queryFn: ({ signal }) => writingApi.fetchDrafts(sponsor.type, sponsor.slug, "all", draftSearch, signal, "archived"),
    enabled: activeTab === "archived" && !!sponsor.slug,
  });
  const { groups: userGroups = [] } = useUserGroups();
  const { data: publicWriting } = useQuery({
    queryKey: ["writing", "anonymous-member-catalog", sponsor.slug],
    queryFn: ({ signal }) => fetchAnonymousMemberWriting(sponsor.slug, signal),
    enabled: sponsor.type === "member" && !!sponsor.slug,
  });
  const publicWritingById = useMemo(
    () => new Map((publicWriting ?? []).map(piece => [piece.id, piece])),
    [publicWriting],
  );
  const groupSlugForWelcomePin = sponsor.type === "group" ? sponsor.slug : null;
  const { pin: welcomePin } = useGroupWelcomePin(groupSlugForWelcomePin);
  const welcomePinnedPieceId = welcomePin?.piece?.id || null;

  useEffect(() => {
    if (typeof window !== "undefined" && window.localStorage.getItem("writing_force_refresh") === "true") {
      window.localStorage.removeItem("writing_force_refresh");
    }
    refetch();
  }, [refetch]);

  console.log("WritingListWrapper - placements:", placements);
  console.log("WritingListWrapper - drafts:", drafts);


  // Ensure placements is always an array to prevent .filter() errors
  const typedPlacements = (Array.isArray(placements) ? placements : []) as FlattenedPlacement[];

  const handleRowClick = (placement: FlattenedPlacement) => {
    onNavigateToDetail({ id: placement.piece_id, slug: placement.piece_slug });
  };

  const handlePublishedEdit = useCallback(
    (placement: FlattenedPlacement) => {
      onNavigateToEditor(placement.piece_id);
    },
    [onNavigateToEditor]
  );

  const handleDraftClick = useCallback(
    (draft: WorkingDocument) => {
      onNavigateToEditor(draft.piece.id);
    },
    [onNavigateToEditor]
  );

  const handleDeleteDraft = useCallback(
    (draft: WorkingDocument) => { setDeletingDraft(draft); },
    []
  );

  const handleStartWriting = useCallback(() => {
    onNavigateToEditor();
  }, [onNavigateToEditor]);

  // Adjust types as needed
  const getCollaboratorDisplayName = (collab: Collaborator) => {
    const first = collab.user.first_name || "";
    const lastOrUsername = collab.user.last_name || collab.user.username || "";
    return `${first} ${lastOrUsername}`.trim();
  };

  const getInitialsFromName = (name: string) =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => part[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);

  type SponsorMeta = {
    key: string;
    label: string;
    imageUrl?: string;
  };

  const groupById = useMemo(() => {
    const map = new Map<string, (typeof userGroups)[number]>();
    userGroups.forEach((group) => map.set(group.id, group));
    return map;
  }, [userGroups]);

  const personalSponsorMeta = useMemo<SponsorMeta>(
    () => ({
      key: "member:self",
      label: "Personal",
      imageUrl: user?.profile?.avatar_url?.trim() || undefined,
    }),
    [user]
  );

  const getPlacementSponsorMeta = useCallback(
    (placement: FlattenedPlacement): SponsorMeta => {
      if (sponsor.type === "group") {
        return {
          key: `group:${sponsor.slug}`,
          label: sponsor.displayName || sponsor.slug,
        };
      }

      const sourceId = placement.sponsor_object_id;
      const group = sourceId ? groupById.get(sourceId) : undefined;
      const sourceType = placement.sponsor_content_type;
      if (sourceId && (group || sourceType === "group")) {
        const imageUrl =
          getBestEmblemUrl(group?.emblem, 48) ||
          group?.profile_image_url ||
          group?.profile_image ||
          undefined;
        return {
          key: `group:${sourceId}`,
          label: group?.title || "Unknown group",
          imageUrl,
        };
      }
      // The published list can omit the sponsor type. An unmatched ID alone
      // does not prove that a piece belongs to the member.
      if (sourceId && sourceId !== user?.id && !["member", "user", "customuser"].includes(sourceType ?? "")) {
        return { key: `source:${sourceId}`, label: "Unknown source" };
      }
      return personalSponsorMeta;
    },
    [groupById, personalSponsorMeta, sponsor.displayName, sponsor.slug, sponsor.type, user?.id]
  );

  const getDraftSponsorMeta = useCallback(
    (draft: WorkingDocument): SponsorMeta => {
      if (sponsor.type === "group") {
        return {
          key: `group:${sponsor.slug}`,
          label: sponsor.displayName || sponsor.slug,
        };
      }

      const pieceUnknown = draft.piece as unknown as {
        sponsor_content_type?: string;
        sponsor_object_id?: string;
      };
      const sourceId = pieceUnknown.sponsor_object_id;
      const group = sourceId ? groupById.get(sourceId) : undefined;
      if (sourceId && (group || pieceUnknown.sponsor_content_type === "group")) {
        const imageUrl =
          getBestEmblemUrl(group?.emblem, 48) ||
          group?.profile_image_url ||
          group?.profile_image ||
          undefined;
        return {
          key: `group:${sourceId}`,
          label: group?.title || "Group",
          imageUrl,
        };
      }
      return personalSponsorMeta;
    },
    [groupById, personalSponsorMeta, sponsor.displayName, sponsor.slug, sponsor.type]
  );

  const renderSponsorSquare = useCallback((meta: SponsorMeta) => {
    if (meta.imageUrl) {
      return (
        <Box
          w="24px"
          h="24px"
          borderRadius="sm"
          overflow="hidden"
          borderWidth="1px"
          borderColor="gray.200"
          flexShrink={0}
        >
          <Image
            src={meta.imageUrl}
            alt={meta.label}
            width={24}
            height={24}
            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          />
        </Box>
      );
    }

    return (
      <Box
        w="24px"
        h="24px"
        borderRadius="sm"
        bg="gray.100"
        borderWidth="1px"
        borderColor="gray.200"
        display="flex"
        alignItems="center"
        justifyContent="center"
        color="gray.500"
        flexShrink={0}
      >
        <IconMapPin size={14} />
      </Box>
    );
  }, []);


  const placementsWithReader = typedPlacements.map((placement) => {
    if (placement.piece_status !== "published") return placement;

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://www.crossroads.place";
    if (sponsor.type === "member") {
      const publicPiece = publicWritingById.get(placement.piece_id);
      if (!publicPiece) return placement;
      return { ...placement, public_read_url: new URL(publicWritingPath(sponsor.slug, publicPiece), siteUrl).href };
    }

    if (!["public", "unlisted"].includes(placement.visibility)) return placement;
    const path = publicWritingPath("", { slug: placement.piece_slug, sponsor_group: sponsor });
    return { ...placement, public_read_url: new URL(path, siteUrl).href };
  });

  const processedPieces = placementsWithReader
    .filter((p: FlattenedPlacement) => p.piece_status === 'published')
    .sort((a: FlattenedPlacement, b: FlattenedPlacement) => {
      // Member view: newest updates first.
      if (sponsor.type === "member") {
        return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
      }

      // Group view: preserve pin + announcement prioritization.
      if (a.pinned_at && !b.pinned_at) return -1;
      if (b.pinned_at && !a.pinned_at) return 1;
      if (a.is_announcement && !b.is_announcement) return -1;
      if (b.is_announcement && !a.is_announcement) return 1;
      return new Date(b.published_at).getTime() - new Date(a.published_at).getTime();
    });

  const processedDrafts = (Array.isArray(drafts) ? drafts : [])
    .filter((draft: WorkingDocument) => {
      // If both filters are off, show nothing
      if (!showSolo && !showCollab) return false;

      const isCollab = draft.is_collaborative;
      if (showSolo && !showCollab && isCollab) return false;
      if (!showSolo && showCollab && !isCollab) return false;

      // Text matching is performed by the server against the complete draft.
      return true;
    })
    .sort((a: WorkingDocument, b: WorkingDocument) => {
      return new Date(b.last_saved_at).getTime() - new Date(a.last_saved_at).getTime();
    });

  const archiveAction = {
    label: "Move to Archive",
    icon: <IconArchive size={16} />,
    onClick: ((draft: WorkingDocument) => archivePiece.mutate(draft.piece.id)) as any, // eslint-disable-line @typescript-eslint/no-explicit-any
    variant: "ghost" as const,
    colorScheme: "gray",
  };

  // Custom renderers for drafts
  const renderDraftTitle = (draft: WorkingDocument) => {
    const displayTitle = draft.title || "Untitled Draft";
    const isCollab = draft.is_collaborative;
    const sponsorMeta = getDraftSponsorMeta(draft);

    return (
      <HStack gap={2} align="center" wrap="wrap">
        {(groupingMode === "by-tag" || groupingMode === "by-where") && renderSponsorSquare(sponsorMeta)}
        {/* Icon: Different for solo vs collab */}
        {isCollab ? (
          <IconUsersGroup size={18} color="purple" />
        ) : (
          <IconUser size={18} color="gray" />
        )}

        {/* Living Book indicator — only shown when this piece is an LB trunk */}
        {draft.living_book_id && (
          <IconBook2
            size={16}
            color="#319795"
            style={{ flexShrink: 0 }}
            title="Living Book"
          />
        )}

        <Text fontWeight="semibold" fontSize="md" color="gray.900" _dark={{ color: "white" }} lineClamp={1}>
          {displayTitle}
        </Text>

        <Badge size="sm" bg={badgeBg} color={badgeColor} px={2} py={1} rounded="full">
          {activeTab === "archived" ? "Archived" : "Draft"}
        </Badge>
        {draft.draft_content_mismatch && (
          <Tooltip content="Draft content is saved, but its WritingPiece is marked empty." portalled={false}>
            <Badge size="sm" colorPalette="orange" variant="subtle">Metadata mismatch</Badge>
          </Tooltip>
        )}
        {welcomePinnedPieceId && draft.piece.id === welcomePinnedPieceId && (
          <Badge size="sm" colorScheme="orange" px={2} py={1} rounded="full">
            Welcome pin
          </Badge>
        )}

        {/* Collaborator Avatars (replace count badge) */}
        {isCollab &&
          draft.collaborators &&
          draft.collaborators.length > 0 && (
            <HStack gap={-2}>
              {draft.collaborators.slice(0, 4).map((collab) => {
                const displayName = getCollaboratorDisplayName(collab);
                const initials = getInitialsFromName(displayName);

                return (
                  <Tooltip
                    key={collab.id}
                    content={`${displayName} (@${collab.user.username}) - ${collab.role}`}
                    portalled={false}
                    positioning={{ placement: "top" }}
                  >
                    <Avatar.Root
                      size="xs"
                      colorPalette={collab.role === "editor" ? "blue" : "purple"}
                    >
                      <Avatar.Fallback>{initials}</Avatar.Fallback>
                    </Avatar.Root>
                  </Tooltip>
                );
              })}

              {draft.collaborators.length > 4 && (
                <Badge size="xs" variant="subtle" colorScheme="gray">
                  +{draft.collaborators.length - 4}
                </Badge>
              )}
            </HStack>
          )}
      </HStack>
    );
  };

  const renderDraftDescription = (draft: WorkingDocument) => {
    const excerpt = draft.excerpt;

    if (!excerpt) {
      // Use body_preview (lightweight server-side extract) or fall back to body_json
      const preview = (draft as unknown as { body_preview?: string }).body_preview;
      if (preview) {
        return (
          <Text fontSize="sm" color={textSecondary} lineClamp={2} wordBreak="break-word">
            {preview}
          </Text>
        );
      }
      if (draft.body_json?.content) {
        const textContent = extractDisplayTextFromProseMirror(draft.body_json as ProseMirrorDoc);
        if (textContent) {
          return (
            <Text fontSize="sm" color={textSecondary} lineClamp={2} wordBreak="break-word">
              {textContent}
            </Text>
          );
        }
      }
      return (
        <Text fontSize="sm" color={textSecondary} fontStyle="italic">
          No content yet...
        </Text>
      );
    }

    return (
      <Text fontSize="sm" color={textSecondary} lineClamp={2} wordBreak="break-word">
        {excerpt}
      </Text>
    );
  };

  const renderDraftMetadata = (draft: WorkingDocument) => {
    const lastSaved = new Date(draft.last_saved_at);
    const autoSaveText =
      draft.auto_save_count > 0 ? `Autosaved ${draft.auto_save_count} times` : "Not yet saved";
    const draftTags =
      (draft as { tags_list?: string[] }).tags_list ||
      ((draft as { piece?: { tags_list?: string[] } }).piece?.tags_list ?? []);

    return (
      <VStack align="stretch" gap={2} mt={1}>
        <HStack gap={4} fontSize="xs" color="gray.400">
          <HStack gap={1}>
            <IconClock size={12} />
            <Text>Last saved {formatDistanceToNow(lastSaved, { addSuffix: true })}</Text>
          </HStack>
          <Text>•</Text>
          <Text>{autoSaveText}</Text>
        </HStack>

        {draftTags.length > 0 && (
          <Wrap gap={2}>
            {draftTags.map((tag) => (
              <WrapItem key={tag}>
                <Badge size="xs" variant="subtle" colorScheme="gray">
                  {tag}
                </Badge>
              </WrapItem>
            ))}
          </Wrap>
        )}

        {/* {draft.is_collaborative && draft.collaborators && draft.collaborators.length > 0 && (
          <HStack gap={2}>
            <IconUsers size={14} color="gray" />
            <HStack gap={-2}>
              {draft.collaborators.slice(0, 4).map((collab) => (
                <Tooltip
                  key={collab.id}
                  content={`${collab.user.first_name || ''} ${collab.user.last_name || ''} (@${collab.user.username}) - ${collab.role}`}
                >
                  <Avatar
                    name={`${collab.user.first_name || ''} ${collab.user.last_name || collab.user.username}`}
                    size="xs"
                    colorPalette={collab.role === 'editor' ? 'blue' : 'purple'}
                  />
                </Tooltip>
              ))}
              {draft.collaborators.length > 4 && (
                <Badge size="xs" variant="subtle" colorScheme="gray">
                  +{draft.collaborators.length - 4}
                </Badge>
              )}
            </HStack>
          </HStack>
        )} */}
      </VStack>
    );
  };

  const matchesPublishedSearch = useCallback(
    (placement: FlattenedPlacement) => {
      if (!searchFilter) return true;
      const needle = searchFilter.toLowerCase();
      const title = placement.piece_title?.toLowerCase() || "";
      const excerpt = placement.display?.excerpt?.toLowerCase() || "";
      return title.includes(needle) || excerpt.includes(needle);
    },
    [searchFilter]
  );

  const filteredPublishedPieces = processedPieces
    .filter(matchesPublishedSearch)
    .map((placement) => {
      const sponsorMeta = getPlacementSponsorMeta(placement);
      return {
        ...placement,
        sponsor_label: sponsorMeta.label,
        sponsor_image_url: sponsorMeta.imageUrl || null,
      };
    });

  const listPublishedPieces = useMemo(() => {
    const sorted = filteredPublishedPieces.slice().sort((a, b) => {
      const aTime =
        dateSortField === "created"
          ? new Date(a.created_at).getTime()
          : new Date(a.updated_at || a.published_at || a.created_at).getTime();
      const bTime =
        dateSortField === "created"
          ? new Date(b.created_at).getTime()
          : new Date(b.updated_at || b.published_at || b.created_at).getTime();
      return dateSortOrder === "desc" ? bTime - aTime : aTime - bTime;
    });
    return sorted;
  }, [filteredPublishedPieces, dateSortField, dateSortOrder]);

  const listDrafts = useMemo(() => {
    const sorted = processedDrafts.slice().sort((a, b) => {
      const aTime =
        dateSortField === "created"
          ? new Date(a.piece.created_at).getTime()
          : new Date(a.last_saved_at || a.piece.updated_at || a.piece.created_at).getTime();
      const bTime =
        dateSortField === "created"
          ? new Date(b.piece.created_at).getTime()
          : new Date(b.last_saved_at || b.piece.updated_at || b.piece.created_at).getTime();
      return dateSortOrder === "desc" ? bTime - aTime : aTime - bTime;
    });
    return sorted;
  }, [processedDrafts, dateSortField, dateSortOrder]);

  const publishedByIssue = useMemo(
    () => groupItemsByIssue(listPublishedPieces, issueGrouping, (item) => item.piece_id),
    [listPublishedPieces, issueGrouping]
  );
  const draftsByIssue = useMemo(
    () => groupItemsByIssue(listDrafts, issueGrouping, (item) => item.piece.id),
    [listDrafts, issueGrouping]
  );

  const tagGroups = useMemo(() => {
    const groups = new Map<string, FlattenedPlacement[]>();
    const untagged: FlattenedPlacement[] = [];

    filteredPublishedPieces.forEach((placement) => {
      const tags = placement.tags || [];
      if (tags.length === 0) {
        untagged.push(placement);
        return;
      }
      tags.forEach((tag) => {
        if (!groups.has(tag)) groups.set(tag, []);
        groups.get(tag)!.push(placement);
      });
    });

    const entries = Array.from(groups.entries())
      .map(([tag, items]) => {
        const onlyCount = items.filter(
          (item) => (item.tags || []).length === 1 && item.tags?.[0] === tag
        ).length;
        return { tag, items, onlyCount, totalCount: items.length };
      })
      .sort((a, b) => a.tag.localeCompare(b.tag));

    return {
      groups: entries,
      untagged: untagged
        .slice()
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()),
      defaultOpen: entries[0]?.tag ?? null,
    };
  }, [filteredPublishedPieces]);

  const getDraftTags = useCallback((draft: WorkingDocument) => {
    return (
      (draft as { tags_list?: string[] }).tags_list ||
      ((draft as { piece?: { tags_list?: string[] } }).piece?.tags_list ?? [])
    );
  }, []);

  const draftTagGroups = useMemo(() => {
    const groups = new Map<string, WorkingDocument[]>();
    const untagged: WorkingDocument[] = [];

    processedDrafts.forEach((draft) => {
      const tags = getDraftTags(draft);
      if (!tags || tags.length === 0) {
        untagged.push(draft);
        return;
      }
      tags.forEach((tag) => {
        if (!groups.has(tag)) groups.set(tag, []);
        groups.get(tag)!.push(draft);
      });
    });

    const entries = Array.from(groups.entries())
      .map(([tag, items]) => {
        const onlyCount = items.filter((item) => {
          const tags = getDraftTags(item);
          return tags.length === 1 && tags[0] === tag;
        }).length;
        return { tag, items, onlyCount, totalCount: items.length };
      })
      .sort((a, b) => a.tag.localeCompare(b.tag));

    return {
      groups: entries,
      untagged: untagged
        .slice()
        .sort((a, b) => new Date(b.last_saved_at).getTime() - new Date(a.last_saved_at).getTime()),
      defaultOpen: entries[0]?.tag ?? null,
    };
  }, [processedDrafts, getDraftTags]);

  const publishedWhereGroups = useMemo(() => {
    const groups = new Map<string, { sponsor: SponsorMeta; items: FlattenedPlacement[] }>();
    filteredPublishedPieces.forEach((item) => {
      const sponsorMeta = getPlacementSponsorMeta(item);
      if (!groups.has(sponsorMeta.key)) {
        groups.set(sponsorMeta.key, { sponsor: sponsorMeta, items: [] });
      }
      groups.get(sponsorMeta.key)!.items.push(item);
    });
    return Array.from(groups.values())
      .map((entry) => ({
        ...entry,
        items: entry.items.sort(
          (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        ),
      }))
      .sort((a, b) => a.sponsor.label.localeCompare(b.sponsor.label));
  }, [filteredPublishedPieces, getPlacementSponsorMeta]);

  const draftWhereGroups = useMemo(() => {
    const groups = new Map<string, { sponsor: SponsorMeta; items: WorkingDocument[] }>();
    processedDrafts.forEach((item) => {
      const sponsorMeta = getDraftSponsorMeta(item);
      if (!groups.has(sponsorMeta.key)) {
        groups.set(sponsorMeta.key, { sponsor: sponsorMeta, items: [] });
      }
      groups.get(sponsorMeta.key)!.items.push(item);
    });
    return Array.from(groups.values())
      .map((entry) => ({
        ...entry,
        items: entry.items.sort(
          (a, b) => new Date(b.last_saved_at).getTime() - new Date(a.last_saved_at).getTime()
        ),
      }))
      .sort((a, b) => a.sponsor.label.localeCompare(b.sponsor.label));
  }, [processedDrafts, getDraftSponsorMeta]);

  // Category groups — published pieces grouped by Category, with uncategorized bucket
  const categoryGroups = useMemo(() => {
    const catMap = new Map<string, { category: WritingCategoryWithMeta; items: FlattenedPlacement[] }>();
    const uncategorized: FlattenedPlacement[] = [];

    filteredPublishedPieces.forEach((placement) => {
      const cats = placement.categories;
      if (!cats || cats.length === 0) {
        uncategorized.push(placement);
        return;
      }
      cats.forEach((cat) => {
        if (!catMap.has(cat.id)) {
          const meta = sponsorCategories.find((sc) => sc.id === cat.id) ?? {
            id: cat.id,
            title: cat.title,
            slug: cat.slug,
            latest_piece_updated_at: "",
          };
          catMap.set(cat.id, { category: meta, items: [] });
        }
        catMap.get(cat.id)!.items.push(placement);
      });
    });

    // Also ensure categories from the server are represented even if no filteredPublishedPieces matched
    sponsorCategories.forEach((sc) => {
      if (!catMap.has(sc.id)) {
        catMap.set(sc.id, { category: sc, items: [] });
      }
    });

    const sorted = Array.from(catMap.values())
      .filter((entry) => entry.items.length > 0)
      .map((entry) => ({
        ...entry,
        items: entry.items.sort(
          (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        ),
        latest_updated_at:
          entry.category.latest_piece_updated_at ||
          (entry.items[0]?.updated_at ?? ""),
      }));

    if (categorySortMode === "alpha") {
      sorted.sort((a, b) => a.category.title.localeCompare(b.category.title));
    } else {
      sorted.sort((a, b) => (b.latest_updated_at > a.latest_updated_at ? 1 : -1));
    }

    return { groups: sorted, uncategorized };
  }, [filteredPublishedPieces, sponsorCategories, categorySortMode]);

  const groupByCollection = useMemo(() => createListCollection({
    items: [
      { value: 'by-list', label: 'None' },
      // Issue ordering is a Lens candidate: reusable saved search/filter/sort is not specified yet.
      // See puddlejump/zz/idea-writing-list-issue-lens.md and decisions/positions/context-curation-surface-brief.md.
      { value: 'by-issue', label: 'Issue' },
      { value: 'by-series', label: 'Series' },
      { value: 'by-category', label: 'Category' },
      { value: 'by-tag', label: 'Tag' },
      { value: 'by-where', label: 'Source' },
    ],
  }), []);

  const publishedIssueSections = [
    ...publishedByIssue.groups.map(({ issue, items }) => ({
      key: issue.id, title: issue.title, status: issue.status,
      sponsorLabel: issue.sponsor_label, items,
    })),
    ...(publishedByIssue.unassigned.length ? [{
      key: "no-issue", title: "No Issue", status: null,
      sponsorLabel: null, items: publishedByIssue.unassigned,
    }] : []),
  ];
  const draftIssueSections = [
    ...draftsByIssue.groups.map(({ issue, items }) => ({
      key: issue.id, title: issue.title, status: issue.status,
      sponsorLabel: issue.sponsor_label, items,
    })),
    ...(draftsByIssue.unassigned.length ? [{
      key: "no-issue", title: "No Issue", status: null,
      sponsorLabel: null, items: draftsByIssue.unassigned,
    }] : []),
  ];

  return (
    <Box>
      {/* Header */}
      <VStack align="stretch" gap={6} mb={4}>
        <HStack justify="space-between" align="center" wrap="wrap" gap={3}>
          <Box>
            <Heading size="xl" color="green.600" mb={2}>
              Writing & Content
            </Heading>
            {/* {sponsor.displayName && <Text color={textSecondary}>{sponsor.displayName}</Text>} */}
          </Box>
          <HStack gap={2}>
            {canRecord && sponsor.type === "group" && (
              <ScreencastCaptureButton groupSlug={sponsor.slug} />
            )}
          </HStack>
        </HStack>
      </VStack>

      {/* Tabs */}
      <Tabs.Root value={activeTab} onValueChange={(value) => handleTabChange(value.value)}>
        <Tabs.List mb={6}>
          <Tabs.Trigger value="published">
            <IconArticle size={16} />
            Published ({processedPieces.length})
          </Tabs.Trigger>
          <Tabs.Trigger value="drafts">
            <IconFileText size={16} />
            Drafts ({processedDrafts.length})
          </Tabs.Trigger>
          <Box className="wlw-archive-separator" aria-hidden="true" alignSelf="center" h="1.25rem" w="1px" mx={2} bg="border.emphasized" />
          <Tabs.Trigger value="archived">
            <IconArchive size={16} />
            Archived{archived ? ` (${archived.length})` : ""}
          </Tabs.Trigger>
          <Tabs.Indicator />
        </Tabs.List>

        {/* Search + toolbar row */}
        <Box
          mb={4}
          w="full"
          display="grid"
          gridTemplateColumns="minmax(0, 40%) minmax(0, 60%)"
          columnGap={6}
          alignItems="center"
        >
          <HStack>
            <IconSearch size={16} color="gray" />
            <Input
              placeholder={activeTab === "published" ? "Search published..." : activeTab === "drafts" ? "Search drafts..." : "Search archived..."}
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              variant="subtle"
            />
          </HStack>

          <Box display={activeTab === "archived" ? "none" : "flex"} justifyContent="flex-end" minW={0}>
            <HStack gap={3} wrap="wrap" justify="flex-end" w="full">
              <DraftFilterToolbar
                showSolo={showSolo}
                showCollab={showCollab}
                onToggleShowSolo={() => setShowSolo(!showSolo)}
                onToggleShowCollab={() => setShowCollab(!showCollab)}
                onShowAll={() => {}}
                onCreateNew={handleStartWriting}
                canCreate={canCreatePost}
                showSoloCollab={true}
                showAllButton={false}
              />
              <HStack gap={2} align="center">
                <Text fontSize="sm" color="gray.500" flexShrink={0}>Group by</Text>
                <Select.Root
                  size="sm"
                  collection={groupByCollection}
                  value={[groupingMode]}
                  onValueChange={({ value }) =>
                    handleGroupingModeChange((value[0] ?? 'by-list') as GroupingMode)
                  }
                  w="140px"
                >
                  <Select.Control>
                    <Select.Trigger>
                      <Select.ValueText />
                    </Select.Trigger>
                  </Select.Control>
                  <Portal>
                    <Select.Positioner>
                      <Select.Content>
                        {groupByCollection.items.map((item) => (
                          <Select.Item key={item.value} item={item}>
                            {item.label}
                          </Select.Item>
                        ))}
                      </Select.Content>
                    </Select.Positioner>
                  </Portal>
                </Select.Root>
              </HStack>
              {groupingMode === "by-list" && (
                <>
                  <Button size="sm" variant="outline" onClick={handleDateSortFieldToggle}>
                    {dateSortField === "recent" ? "Sort: Recent activity" : "Sort: Creation date"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={handleDateSortOrderToggle}>
                    {dateSortOrder === "desc" ? "Newest first" : "Oldest first"}
                  </Button>
                </>
              )}
            </HStack>
          </Box>
        </Box>

        {/* Tab Content */}
        <Tabs.Content value="published">
          {groupingMode === "by-list" ? (
            <UniversalDataTable<FlattenedPlacement>
              data={listPublishedPieces}
              title=""
              isLoading={placementsLoading}
              error={placementsError ? "Failed to load writing" : null}
              columns={postsColumns(
                handleRowClick,
                canManagePosts ? handlePublishedEdit : undefined,
                welcomePinnedPieceId
              )}
              showAvatar={false}
              emptyStateMessage="No published content found"
              showCreateButton={false}
              onRowClick={handleRowClick}
              canView={() => true}
              canEdit={() => canManagePosts}
              pageSize={25}
              defaultSort={{ field: "post_info", order: "desc" }}
            />
          ) : groupingMode === "by-issue" ? (
            issuesError ? <Text color="red.500">Could not load Issue grouping.</Text> :
            issuesLoading ? <Text color={textSecondary}>Loading Issues...</Text> :
            publishedIssueSections.length === 0 ? <Text color={textSecondary}>No published content found.</Text> : (
              <Accordion.Root className="wlw-published-issues" collapsible multiple
                value={pubIssueAcc ?? [publishedIssueSections[0].key]}
                onValueChange={(e) => { setPubIssueAcc(e.value); saveAcc(`${issueAccStorageKey}:published`, e.value); }}>
                {publishedIssueSections.map((section) => (
                  <Accordion.Item className="wlw-published-issue" key={section.key} value={section.key}>
                    <Accordion.ItemTrigger>
                      <HStack justify="space-between" w="full">
                        <HStack gap={2} minW={0}>
                          <Text fontWeight="semibold" lineClamp={1}>{section.title}</Text>
                          {section.status && <Badge size="sm" variant="subtle">{section.status}</Badge>}
                          {sponsor.type === "member" && section.sponsorLabel && (
                            <Text color={textSecondary} fontSize="xs">{section.sponsorLabel}</Text>
                          )}
                          <Badge size="sm" variant="subtle">{section.items.length}</Badge>
                        </HStack>
                        <Accordion.ItemIndicator />
                      </HStack>
                    </Accordion.ItemTrigger>
                    <Accordion.ItemContent>
                      <Box className="wlw-published-issue-body" pt={3}>
                        <UniversalDataTable<FlattenedPlacement>
                          key={section.key}
                          data={section.items}
                          title=""
                          columns={postsColumns(handleRowClick, canManagePosts ? handlePublishedEdit : undefined, welcomePinnedPieceId)}
                          showAvatar={false}
                          onRowClick={handleRowClick}
                          canView={() => true}
                          canEdit={() => canManagePosts}
                          showCreateButton={false}
                          preserveOrder
                        />
                      </Box>
                    </Accordion.ItemContent>
                  </Accordion.Item>
                ))}
              </Accordion.Root>
            )
          ) : groupingMode === "by-tag" ? (
            <>
              <Accordion.Root
                collapsible
                multiple
                value={pubTagAcc ?? (tagGroups.defaultOpen ? [tagGroups.defaultOpen] : [])}
                onValueChange={(e) => { setPubTagAcc(e.value); saveAcc("writing_acc_pub_tag", e.value); }}
              >
                {tagGroups.groups.map((group) => (
                  <Accordion.Item key={group.tag} value={group.tag}>
                    <Accordion.ItemTrigger>
                      <HStack justify="space-between" w="full">
                        <HStack gap={3}>
                          <Text fontWeight="semibold"> 🏷️ {group.tag}</Text>
                          <HStack gap={1} fontSize="xs" color="gray.500">
                            <Tooltip content={`${group.onlyCount} pieces have only this tag`}>
                              <Text>({group.onlyCount}</Text>
                            </Tooltip>
                            <Text>/</Text>
                            <Tooltip content={`${group.totalCount} pieces include this tag`}>
                              <Text>{group.totalCount})</Text>
                            </Tooltip>
                          </HStack>
                        </HStack>
                        <Accordion.ItemIndicator />
                      </HStack>
                    </Accordion.ItemTrigger>
                    <Accordion.ItemContent>
                      <Box pt={4}>
                        <UniversalDataTable<FlattenedPlacement>
                          data={group.items}
                          title=""
                          isLoading={placementsLoading}
                          error={placementsError ? "Failed to load writing" : null}
                          columns={postsColumns(
                            handleRowClick,
                            canManagePosts ? handlePublishedEdit : undefined,
                            welcomePinnedPieceId
                          )}
                          showAvatar={false}
                          emptyStateMessage="No published content found"
                          showCreateButton={false}
                          onRowClick={handleRowClick}
                          canView={() => true}
                          canEdit={() => canManagePosts}
                          pageSize={25}
                          defaultSort={{ field: "post_info", order: "desc" }}
                        />
                      </Box>
                    </Accordion.ItemContent>
                  </Accordion.Item>
                ))}
              </Accordion.Root>
              {tagGroups.untagged.length > 0 && (
                <Box mt={6}>
                  <UniversalDataTable<FlattenedPlacement>
                    data={tagGroups.untagged}
                    title="Untagged"
                    isLoading={placementsLoading}
                    error={placementsError ? "Failed to load writing" : null}
                    columns={postsColumns(
                      handleRowClick,
                      canManagePosts ? handlePublishedEdit : undefined,
                      welcomePinnedPieceId
                    )}
                    showAvatar={false}
                    emptyStateMessage="No untagged content found"
                    showCreateButton={false}
                    onRowClick={handleRowClick}
                    canView={() => true}
                    canEdit={() => canManagePosts}
                    pageSize={25}
                    defaultSort={{ field: "post_info", order: "desc" }}
                  />
                </Box>
              )}
            </>
          ) : groupingMode === "by-where" ? (
            <Box maxH="62vh" overflowY="auto" pr={1}>
              <Accordion.Root
                collapsible
                multiple
                value={pubWhereAcc ?? (publishedWhereGroups[0] ? [publishedWhereGroups[0].sponsor.key] : [])}
                onValueChange={(e) => { setPubWhereAcc(e.value); saveAcc("writing_acc_pub_where", e.value); }}
              >
                {publishedWhereGroups.map((group) => (
                  <Accordion.Item key={group.sponsor.key} value={group.sponsor.key}>
                    <Accordion.ItemTrigger>
                      <HStack justify="space-between" w="full">
                        <HStack gap={3}>
                          {renderSponsorSquare(group.sponsor)}
                          <Text fontWeight="semibold">{group.sponsor.label}</Text>
                          <Badge size="sm" variant="subtle">{group.items.length}</Badge>
                        </HStack>
                        <Accordion.ItemIndicator />
                      </HStack>
                    </Accordion.ItemTrigger>
                    <Accordion.ItemContent>
                      <Box pt={4}>
                        <UniversalDataTable<FlattenedPlacement>
                          data={group.items}
                          title=""
                          isLoading={placementsLoading}
                          error={placementsError ? "Failed to load writing" : null}
                          columns={postsColumns(
                            handleRowClick,
                            canManagePosts ? handlePublishedEdit : undefined,
                            welcomePinnedPieceId
                          )}
                          showAvatar={false}
                          emptyStateMessage="No published content found"
                          showCreateButton={false}
                          onRowClick={handleRowClick}
                          canView={() => true}
                          canEdit={() => canManagePosts}
                          pageSize={25}
                          defaultSort={{ field: "post_info", order: "desc" }}
                        />
                      </Box>
                    </Accordion.ItemContent>
                  </Accordion.Item>
                ))}
              </Accordion.Root>
            </Box>
          ) : groupingMode === "by-category" ? (
            <Box>
              <HStack justify="flex-end" mb={4} gap={2}>
                <Button
                  size="xs"
                  variant={categorySortMode === "updated" ? "solid" : "outline"}
                  onClick={() => setCategorySortMode("updated")}
                >
                  Most recently updated
                </Button>
                <Button
                  size="xs"
                  variant={categorySortMode === "alpha" ? "solid" : "outline"}
                  onClick={() => setCategorySortMode("alpha")}
                >
                  Alphabetical
                </Button>
              </HStack>
              {categoryGroups.groups.length === 0 && categoryGroups.uncategorized.length === 0 ? (
                <Text color={textSecondary} fontSize="sm">No categories assigned yet.</Text>
              ) : (
                <Accordion.Root collapsible multiple defaultValue={categoryGroups.groups[0] ? [categoryGroups.groups[0].category.id] : []}>
                  {categoryGroups.groups.map((entry) => (
                    <Accordion.Item key={entry.category.id} value={entry.category.id}>
                      <Accordion.ItemTrigger>
                        <HStack justify="space-between" w="full">
                          <HStack gap={2}>
                            <IconFolder size={16} />
                            <Text fontWeight="semibold">{entry.category.title}</Text>
                            <Badge size="sm" variant="subtle">{entry.items.length}</Badge>
                          </HStack>
                          <Accordion.ItemIndicator />
                        </HStack>
                      </Accordion.ItemTrigger>
                      <Accordion.ItemContent>
                        <Box pt={4}>
                          <UniversalDataTable<FlattenedPlacement>
                            data={entry.items}
                            title=""
                            isLoading={placementsLoading}
                            error={placementsError ? "Failed to load writing" : null}
                            columns={postsColumns(
                              handleRowClick,
                              canManagePosts ? handlePublishedEdit : undefined,
                              welcomePinnedPieceId
                            )}
                            showAvatar={false}
                            emptyStateMessage="No pieces in this folder"
                            showCreateButton={false}
                            onRowClick={handleRowClick}
                            canView={() => true}
                            canEdit={() => canManagePosts}
                            pageSize={25}
                            defaultSort={{ field: "post_info", order: "desc" }}
                          />
                        </Box>
                      </Accordion.ItemContent>
                    </Accordion.Item>
                  ))}
                </Accordion.Root>
              )}
              {categoryGroups.uncategorized.length > 0 && (
                <Box mt={6}>
                  <UniversalDataTable<FlattenedPlacement>
                    data={categoryGroups.uncategorized}
                    title="Uncategorized"
                    isLoading={placementsLoading}
                    error={placementsError ? "Failed to load writing" : null}
                    columns={postsColumns(
                      handleRowClick,
                      canManagePosts ? handlePublishedEdit : undefined,
                      welcomePinnedPieceId
                    )}
                    showAvatar={false}
                    emptyStateMessage="No uncategorized pieces"
                    showCreateButton={false}
                    onRowClick={handleRowClick}
                    canView={() => true}
                    canEdit={() => canManagePosts}
                    pageSize={25}
                    defaultSort={{ field: "post_info", order: "desc" }}
                  />
                </Box>
              )}
            </Box>
          ) : groupingMode === "by-series" ? (
            <HStack align="start" gap={0}>
              {/* Phase A — Series left rail */}
              <Box
                w="180px"
                flexShrink={0}
                borderRightWidth="1px"
                borderColor="gray.200"
                pr={3}
                mr={4}
              >
                <VStack align="stretch" gap={0}>
                  {/* All */}
                  <Box
                    px={2}
                    py={2}
                    borderRadius="md"
                    cursor="pointer"
                    bg={selectedSeriesKey === undefined ? 'blue.50' : undefined}
                    fontWeight={selectedSeriesKey === undefined ? 'semibold' : 'normal'}
                    fontSize="sm"
                    onClick={() => setSelectedSeriesKey(undefined)}
                    _hover={{ bg: 'gray.50' }}
                  >
                    All pieces
                  </Box>

                  {/* Named series */}
                  {seriesList.map(s => {
                    const count = [...(Array.isArray(drafts) ? drafts : [])].filter(
                      d => d.piece.series_id === s.id
                    ).length + typedPlacements.filter(p => p.series_id === s.id).length
                    return (
                      <Box
                        key={s.id}
                        px={2}
                        py={2}
                        borderRadius="md"
                        cursor="pointer"
                        bg={selectedSeriesKey === s.id ? 'blue.50' : undefined}
                        fontWeight={selectedSeriesKey === s.id ? 'semibold' : 'normal'}
                        fontSize="sm"
                        onClick={() => setSelectedSeriesKey(s.id)}
                        _hover={{ bg: 'gray.50' }}
                      >
                        <HStack justify="space-between">
                          <Text lineClamp={1}>{s.title}</Text>
                          <Badge size="xs" colorPalette="gray" variant="subtle">{count}</Badge>
                        </HStack>
                      </Box>
                    )
                  })}

                  {/* Unassigned */}
                  <Box
                    px={2}
                    py={2}
                    borderRadius="md"
                    cursor="pointer"
                    bg={selectedSeriesKey === null ? 'blue.50' : undefined}
                    fontWeight={selectedSeriesKey === null ? 'semibold' : 'normal'}
                    fontSize="sm"
                    color="gray.500"
                    onClick={() => setSelectedSeriesKey(null)}
                    _hover={{ bg: 'gray.50' }}
                  >
                    Unassigned
                  </Box>
                </VStack>
              </Box>

              {/* Series group view */}
              <Box flex={1} minW={0}>
                <SeriesGroupView
                  placements={placementsWithReader}
                  drafts={Array.isArray(drafts) ? drafts : []}
                  onEdit={onNavigateToEditor}
                  onDetail={(slug: string) => onNavigateToDetail({ id: '', slug })}
                  groupId={sponsor.type === 'group' ? sponsor.id : undefined}
                  memberId={sponsor.type === 'member' ? (user?.id as number | undefined) : undefined}
                  allSeries={seriesList}
                  filterSeriesKey={selectedSeriesKey}
                  onSeriesCreated={() => {
                    void queryClient.invalidateQueries({ queryKey: ['writing', 'series', sponsor.type, sponsor.slug] })
                  }}
                  onRefresh={() => {
                    void queryClient.invalidateQueries({ queryKey: ['writing', 'placements', sponsor.type, sponsor.slug] })
                    void queryClient.invalidateQueries({ queryKey: ['writing', 'drafts', sponsor.type, sponsor.slug] })
                  }}
                />
              </Box>
            </HStack>
          ) : null}
        </Tabs.Content>

        <Tabs.Content value="archived" className="wlw-archived-content">
          {(archivePiece.error || restorePiece.error) && (
            <Text role="alert" color="red.500" mb={3}>{(restorePiece.error || archivePiece.error)?.message}</Text>
          )}
          {archivedError ? (
            <Box role="alert">
              <Text color="red.500" mb={3}>Could not load archived drafts. Please try again.</Text>
              <Button onClick={() => void refetchArchived()}>Try again</Button>
            </Box>
          ) : (
            <UniversalDataTable<WorkingDocument>
              data={archived ?? []}
              title=""
              isLoading={archivedLoading}
              emptyStateMessage="Nothing archived"
              emptyStateSubtitle="Drafts you move to the Archive appear here"
              actions={[
                {
                  label: "Restore to Drafts",
                  icon: <IconArchiveOff size={16} />,
                  onClick: ((draft: WorkingDocument) => restorePiece.mutate(draft.piece.id)) as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                  variant: "ghost",
                  colorScheme: "green",
                },
                {
                  label: "Delete Draft",
                  icon: <IconTrash size={16} />,
                  onClick: handleDeleteDraft as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                  variant: "ghost",
                  colorScheme: "red",
                },
              ]}
              showCreateButton={false}
              canEdit={() => false}
              canView={() => false}
              renderTitle={renderDraftTitle}
              renderDescription={renderDraftDescription}
              renderMetadata={renderDraftMetadata}
              defaultSort={{ field: "item_info", order: "desc" }}
            />
          )}
        </Tabs.Content>

        <Tabs.Content value="drafts" className="wrl-drafts-content">
          {archivePiece.error && <Text role="alert" color="red.500" mb={3}>{archivePiece.error.message}</Text>}
          {draftsLoading ? (
            <Text role="status" color={textSecondary}>Loading drafts...</Text>
          ) : draftsError ? (
            <Box className="wlw-drafts-error" role="alert">
              <Text color="red.500" mb={3}>Could not load drafts. Please try again.</Text>
              <Button onClick={refetch}>Try again</Button>
            </Box>
          ) : groupingMode === "by-list" ? (
            <UniversalDataTable<WorkingDocument>
              data={listDrafts}
              title=""
              isLoading={draftsLoading}
              error={draftsError ? "Could not load drafts. Please try again." : null}
              showAvatar={true}
              renderAvatar={(draft: WorkingDocument) => (
                <Avatar.Root size="lg" bg={draft.is_collaborative ? "purple.100" : "gray.100"}>
                  <Avatar.Fallback>
                    {draft.is_collaborative ? (
                      <IconUsersGroup size={20} color="purple" />
                    ) : (
                      <IconUser size={20} color="gray" />
                    )}
                  </Avatar.Fallback>
                </Avatar.Root>
              )}
              emptyStateMessage="No drafts found"
              emptyStateSubtitle="Create a draft to get started"
              actions={[
                {
                  label: "Edit Draft",
                  icon: <IconEdit size={16} />,
                  onClick: handleDraftClick as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                  variant: "ghost",
                  colorScheme: "green",
                },
                archiveAction,
                {
                  label: "Delete Draft",
                  icon: <IconTrash size={16} />,
                  onClick: handleDeleteDraft as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                  variant: "ghost",
                  colorScheme: "red",
                },
              ]}
              onRowClick={handleDraftClick as any} // eslint-disable-line @typescript-eslint/no-explicit-any
              showCreateButton={false}
              canEdit={() => true}
              canView={() => true}
              renderTitle={renderDraftTitle}
              renderDescription={renderDraftDescription}
              renderMetadata={renderDraftMetadata}
              defaultSort={{ field: "item_info", order: "desc" }}
            />
          ) : groupingMode === "by-issue" ? (
            issuesError ? <Text color="red.500">Could not load Issue grouping.</Text> :
            issuesLoading ? <Text color={textSecondary}>Loading Issues...</Text> :
            draftIssueSections.length === 0 ? <Text color={textSecondary}>No drafts found.</Text> : (
              <Accordion.Root className="wlw-draft-issues" collapsible multiple
                value={draftIssueAcc ?? [draftIssueSections[0].key]}
                onValueChange={(e) => { setDraftIssueAcc(e.value); saveAcc(`${issueAccStorageKey}:drafts`, e.value); }}>
                {draftIssueSections.map((section) => (
                  <Accordion.Item className="wlw-draft-issue" key={section.key} value={section.key}>
                    <Accordion.ItemTrigger>
                      <HStack justify="space-between" w="full">
                        <HStack gap={2} minW={0}>
                          <Text fontWeight="semibold" lineClamp={1}>{section.title}</Text>
                          {section.status && <Badge size="sm" variant="subtle">{section.status}</Badge>}
                          {sponsor.type === "member" && section.sponsorLabel && (
                            <Text color={textSecondary} fontSize="xs">{section.sponsorLabel}</Text>
                          )}
                          <Badge size="sm" variant="subtle">{section.items.length}</Badge>
                        </HStack>
                        <Accordion.ItemIndicator />
                      </HStack>
                    </Accordion.ItemTrigger>
                    <Accordion.ItemContent>
                      <Box className="wlw-draft-issue-body" pt={3}>
                        <UniversalDataTable<WorkingDocument>
                          key={section.key}
                          data={section.items}
                          title=""
                          showAvatar
                          renderAvatar={(draft) => (
                            <Avatar.Root size="lg" bg={draft.is_collaborative ? "purple.100" : "gray.100"}>
                              <Avatar.Fallback>
                                {draft.is_collaborative ? <IconUsersGroup size={20} color="purple" /> : <IconUser size={20} color="gray" />}
                              </Avatar.Fallback>
                            </Avatar.Root>
                          )}
                          actions={[
                            { label: "Edit Draft", icon: <IconEdit size={16} />, onClick: handleDraftClick as any, variant: "ghost", colorScheme: "green" }, // eslint-disable-line @typescript-eslint/no-explicit-any
                            archiveAction,
                            { label: "Delete Draft", icon: <IconTrash size={16} />, onClick: handleDeleteDraft as any, variant: "ghost", colorScheme: "red" }, // eslint-disable-line @typescript-eslint/no-explicit-any
                          ]}
                          onRowClick={handleDraftClick as any} // eslint-disable-line @typescript-eslint/no-explicit-any
                          canEdit={() => true}
                          canView={() => true}
                          showCreateButton={false}
                          renderTitle={renderDraftTitle}
                          renderDescription={renderDraftDescription}
                          renderMetadata={renderDraftMetadata}
                          preserveOrder
                        />
                      </Box>
                    </Accordion.ItemContent>
                  </Accordion.Item>
                ))}
              </Accordion.Root>
            )
          ) : groupingMode === "by-tag" ? (
            <>
              <Accordion.Root
                collapsible
                multiple
                value={draftTagAcc ?? (draftTagGroups.defaultOpen ? [draftTagGroups.defaultOpen] : [])}
                onValueChange={(e) => { setDraftTagAcc(e.value); saveAcc("writing_acc_draft_tag", e.value); }}
              >
                {draftTagGroups.groups.map((group) => (
                  <Accordion.Item key={group.tag} value={group.tag}>
                    <Accordion.ItemTrigger>
                      <HStack justify="space-between" w="full">
                        <HStack gap={3}>
                          <Text fontWeight="semibold"> 🏷️ {group.tag}</Text>
                          <HStack gap={1} fontSize="xs" color="gray.500">
                            <Tooltip content={`${group.onlyCount} pieces have only this tag`}>
                              <Text>({group.onlyCount}</Text>
                            </Tooltip>
                            <Text>/</Text>
                            <Tooltip content={`${group.totalCount} pieces include this tag`}>
                              <Text>{group.totalCount})</Text>
                            </Tooltip>
                          </HStack>
                        </HStack>
                        <Accordion.ItemIndicator />
                      </HStack>
                    </Accordion.ItemTrigger>
                    <Accordion.ItemContent>
                      <Box pt={4}>
                        <UniversalDataTable<WorkingDocument>
                          data={group.items}
                          title=""
                          isLoading={draftsLoading}
                          error={draftsError ? "Could not load drafts. Please try again." : null}
                          showAvatar={true}
                          renderAvatar={(draft: WorkingDocument) => (
                            <Avatar.Root size="lg" bg={draft.is_collaborative ? "purple.100" : "gray.100"}>
                              <Avatar.Fallback>
                                {draft.is_collaborative ? (
                                  <IconUsersGroup size={20} color="purple" />
                                ) : (
                                  <IconUser size={20} color="gray" />
                                )}
                              </Avatar.Fallback>
                            </Avatar.Root>
                          )}
                          emptyStateMessage="No drafts found"
                          emptyStateSubtitle="Create a draft to get started"
                          actions={[
                            {
                              label: "Edit Draft",
                              icon: <IconEdit size={16} />,
                              onClick: handleDraftClick as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                              variant: "ghost",
                              colorScheme: "green",
                            },
                                        archiveAction,
                                        {
                              label: "Delete Draft",
                              icon: <IconTrash size={16} />,
                              onClick: handleDeleteDraft as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                              variant: "ghost",
                              colorScheme: "red",
                            },
                          ]}
                          onRowClick={handleDraftClick as any} // eslint-disable-line @typescript-eslint/no-explicit-any
                          showCreateButton={false}
                          canEdit={() => true}
                          canView={() => true}
                          renderTitle={renderDraftTitle}
                          renderDescription={renderDraftDescription}
                          renderMetadata={renderDraftMetadata}
                          defaultSort={{ field: "item_info", order: "desc" }}
                        />
                      </Box>
                    </Accordion.ItemContent>
                  </Accordion.Item>
                ))}
              </Accordion.Root>
              {draftTagGroups.untagged.length > 0 && (
                <Box mt={6}>
                  <UniversalDataTable<WorkingDocument>
                    data={draftTagGroups.untagged}
                    title="Untagged"
                    isLoading={draftsLoading}
                    error={draftsError ? "Could not load drafts. Please try again." : null}
                    showAvatar={true}
                    renderAvatar={(draft: WorkingDocument) => (
                      <Avatar.Root size="lg" bg={draft.is_collaborative ? "purple.100" : "gray.100"}>
                        <Avatar.Fallback>
                          {draft.is_collaborative ? (
                            <IconUsersGroup size={20} color="purple" />
                          ) : (
                            <IconUser size={20} color="gray" />
                          )}
                        </Avatar.Fallback>
                      </Avatar.Root>
                    )}
                    emptyStateMessage="No untagged drafts found"
                    emptyStateSubtitle="Add tags to organize your drafts"
                    actions={[
                      {
                        label: "Edit Draft",
                        icon: <IconEdit size={16} />,
                        onClick: handleDraftClick as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                        variant: "ghost" as const,
                        colorScheme: "green",
                      },
                      ...(sponsor.type === "group" ? [{
                        label: "Make Living Book",
                        icon: <IconBook2 size={16} />,
                        onClick: ((draft: WorkingDocument) => setPromotingPiece({ slug: draft.piece.slug, title: draft.title || draft.piece.title || "Untitled" })) as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                        variant: "ghost" as const,
                        colorScheme: "blue",
                      }] : []),
                      archiveAction,
                      {
                        label: "Delete Draft",
                        icon: <IconTrash size={16} />,
                        onClick: handleDeleteDraft as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                        variant: "ghost" as const,
                        colorScheme: "red",
                      },
                    ]}
                    onRowClick={handleDraftClick as any} // eslint-disable-line @typescript-eslint/no-explicit-any
                    showCreateButton={false}
                    canEdit={() => true}
                    canView={() => true}
                    renderTitle={renderDraftTitle}
                    renderDescription={renderDraftDescription}
                    renderMetadata={renderDraftMetadata}
                    defaultSort={{ field: "item_info", order: "desc" }}
                  />
                </Box>
              )}
            </>
          ) : (
            <Box maxH="62vh" overflowY="auto" pr={1}>
              <Accordion.Root
                collapsible
                multiple
                value={draftWhereAcc ?? (draftWhereGroups[0] ? [draftWhereGroups[0].sponsor.key] : [])}
                onValueChange={(e) => { setDraftWhereAcc(e.value); saveAcc("writing_acc_draft_where", e.value); }}
              >
                {draftWhereGroups.map((group) => (
                  <Accordion.Item key={group.sponsor.key} value={group.sponsor.key}>
                    <Accordion.ItemTrigger>
                      <HStack justify="space-between" w="full">
                        <HStack gap={3}>
                          {renderSponsorSquare(group.sponsor)}
                          <Text fontWeight="semibold">{group.sponsor.label}</Text>
                          <Badge size="sm" variant="subtle">{group.items.length}</Badge>
                        </HStack>
                        <Accordion.ItemIndicator />
                      </HStack>
                    </Accordion.ItemTrigger>
                    <Accordion.ItemContent>
                      <Box pt={4}>
                        <UniversalDataTable<WorkingDocument>
                          data={group.items}
                          title=""
                          isLoading={draftsLoading}
                          error={draftsError ? "Could not load drafts. Please try again." : null}
                          showAvatar={true}
                          renderAvatar={(draft: WorkingDocument) => (
                            <Avatar.Root size="lg" bg={draft.is_collaborative ? "purple.100" : "gray.100"}>
                              <Avatar.Fallback>
                                {draft.is_collaborative ? (
                                  <IconUsersGroup size={20} color="purple" />
                                ) : (
                                  <IconUser size={20} color="gray" />
                                )}
                              </Avatar.Fallback>
                            </Avatar.Root>
                          )}
                          emptyStateMessage="No drafts found"
                          emptyStateSubtitle="Create a draft to get started"
                          actions={[
                            {
                              label: "Edit Draft",
                              icon: <IconEdit size={16} />,
                              onClick: handleDraftClick as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                              variant: "ghost",
                              colorScheme: "green",
                            },
                                        archiveAction,
                                        {
                              label: "Delete Draft",
                              icon: <IconTrash size={16} />,
                              onClick: handleDeleteDraft as any, // eslint-disable-line @typescript-eslint/no-explicit-any
                              variant: "ghost",
                              colorScheme: "red",
                            },
                          ]}
                          onRowClick={handleDraftClick as any} // eslint-disable-line @typescript-eslint/no-explicit-any
                          showCreateButton={false}
                          canEdit={() => true}
                          canView={() => true}
                          renderTitle={renderDraftTitle}
                          renderDescription={renderDraftDescription}
                          renderMetadata={renderDraftMetadata}
                          defaultSort={{ field: "item_info", order: "desc" }}
                        />
                      </Box>
                    </Accordion.ItemContent>
                  </Accordion.Item>
                ))}
              </Accordion.Root>
            </Box>
          )}
        </Tabs.Content>
      </Tabs.Root>

      <DialogRoot open={!!deletingDraft} onOpenChange={({ open: o }) => !o && setDeletingDraft(null)}>
        <DialogContent>
          <DialogHeader>Delete draft?</DialogHeader>
          <DialogCloseTrigger />
          <DialogBody>
            <Text>
              Delete &ldquo;{deletingDraft?.title || "Untitled draft"}&rdquo;? This action cannot be undone.
            </Text>
          </DialogBody>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeletingDraft(null)}>Cancel</Button>
            <Button
              colorPalette="red"
              onClick={() => {
                if (deletingDraft) deleteDraft.mutate(String(deletingDraft.id));
                setDeletingDraft(null);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogRoot>

      {sponsor.type === "group" && (
        <PromotionDialog
          pieceSlug={promotingPiece?.slug ?? ""}
          pieceTitle={promotingPiece?.title ?? ""}
          open={!!promotingPiece}
          onClose={() => setPromotingPiece(null)}
          groupSlug={sponsor.slug}
        />
      )}

    </Box>
  );
}
