// packages/api/src/clients/earthlab/earthlabApi.ts

import { axiosInstance } from "@mixtape/api/lib/axiosInstance";
import type { Dialogue } from "@mixtape/core/types/atriumTypes";

// ============================================================================
// Types
// ============================================================================

export type EnrollmentEligibility = 'group_members' | 'any_member';

export interface CourseListItem {
  id: string;
  title: string;
  slug: string;
  summary: string;
  body: string;
  status: string;
  difficulty_level: string;
  delivery_type: string;
  // Who may enrol, be added or be invited; a Cohort may override only when cohorts_may_override is on.
  enrollment_eligibility: EnrollmentEligibility;
  cohorts_may_override: boolean;
  estimated_duration: number | null;
  learning_objectives: string[];
  flow_mode: string;
  ignored?: string[];
  created_at: string;
  updated_at: string;
}

export interface CourseItemSummary {
  id: string;
  position: number;
  section_title: string;
  content_type: string;
  content_id: string;
  content_title: string;
  content_slug: string;
  estimated_duration: number | null;
}

export interface CourseDetail extends CourseListItem {
  items: CourseItemSummary[];
}

export interface CourseFormData {
  title: string;
  summary?: string;
  body?: string;
  status?: string;
  difficulty_level?: string;
  delivery_type?: string;
  enrollment_eligibility?: EnrollmentEligibility;
  cohorts_may_override?: boolean;
  estimated_duration?: number | null;
  learning_objectives?: string[];
  ignored?: string[];
}

export interface LessonListItem {
  id: string;
  title: string;
  slug: string;
  summary: string;
  body: string;
  status: string;
  difficulty_level: string;
  estimated_duration: number | null;
  tiptap_json: Record<string, unknown> | null;
  module_id: string | null;
  module_order: number;
  created_at: string;
  updated_at: string;
}

export type LessonDetail = LessonListItem;

export interface LessonFormData {
  title: string;
  summary?: string;
  body?: string;
  status?: string;
  difficulty_level?: string;
  estimated_duration?: number | null;
  tiptap_json?: Record<string, unknown> | null;
  /** The week (module) this lesson belongs to; null leaves it unplaced. */
  module_id?: string | null;
  module_order?: number;
}

// ============================================================================
// Course CRUD
// ============================================================================

export async function fetchGroupCourses(groupSlug: string, q?: string): Promise<CourseListItem[]> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses`, {
    params: q ? { q } : undefined,
  });
  return response.data;
}

export interface CoursePreviewFinding {
  level: "red" | "yellow" | "green";
  where: string;
  message: string;
  /** The Shape field the finding is about, when it is about one (null otherwise). */
  field?: string | null;
}

export interface CoursePreview {
  state: "red" | "yellow" | "green";
  creates: string[];
  exists: string[];
  unset: string[];
  not_happening: string[];
  findings: CoursePreviewFinding[];
  markdown: string;
}

/** Dry-run readiness of a course record as scaffold markdown. Writes nothing. */
export async function previewCourse(
  groupSlug: string,
  courseSlug: string,
  ignored: string[] = []
): Promise<CoursePreview> {
  const response = await axiosInstance.post(`/api/earthlab/${groupSlug}/courses/${courseSlug}/preview`, { ignored });
  return response.data;
}

export interface CourseImportResult {
  state: "red" | "yellow" | "green";
  creates: string[];
  exists: string[];
  unset: string[];
  not_happening: string[];
  findings: CoursePreviewFinding[];
  /** Set when the import was applied. */
  course?: CourseListItem;
  modules_created?: number;
  not_applied?: string[];
  /** Set when apply was refused (the plan is red, or the course already exists). */
  error?: string;
}

/**
 * Read a course scaffold (markdown) and return its plan. With apply=true, create the draft
 * course and its modules. A refused apply (409) returns the plan with `error` set; it does not throw.
 */
export async function importCourse(
  groupSlug: string,
  markdown: string,
  apply = false
): Promise<CourseImportResult> {
  const response = await axiosInstance.post(
    `/api/earthlab/${groupSlug}/courses/import`,
    { markdown, apply },
    { validateStatus: (status: number) => status === 200 || status === 201 || status === 409 }
  );
  return response.data;
}

export interface CourseModule {
  id: string;
  title: string;
  order_index: number;
  summary: string | null;
  audience: string | null;
  expectations: string[];
  span: string | null;
  effort_hours: number | null;
  content_pointer: string | null;
}

export type CourseModuleFields = Partial<Omit<CourseModule, "id" | "order_index">>;

export async function fetchCourseModules(groupSlug: string, courseSlug: string): Promise<CourseModule[]> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses/${courseSlug}/modules`);
  return response.data;
}

export async function createCourseModule(
  groupSlug: string,
  courseSlug: string,
  data: CourseModuleFields & { title: string }
): Promise<CourseModule> {
  const response = await axiosInstance.post(`/api/earthlab/${groupSlug}/courses/${courseSlug}/modules`, data);
  return response.data;
}

export async function updateCourseModule(
  groupSlug: string,
  courseSlug: string,
  moduleId: string,
  data: CourseModuleFields
): Promise<CourseModule> {
  const response = await axiosInstance.patch(`/api/earthlab/${groupSlug}/courses/${courseSlug}/modules/${moduleId}`, data);
  return response.data;
}

export async function deleteCourseModule(groupSlug: string, courseSlug: string, moduleId: string): Promise<void> {
  await axiosInstance.delete(`/api/earthlab/${groupSlug}/courses/${courseSlug}/modules/${moduleId}`);
}

export async function createCourse(groupSlug: string, data: CourseFormData): Promise<CourseListItem> {
  const response = await axiosInstance.post(`/api/earthlab/${groupSlug}/courses`, data);
  return response.data;
}

export async function fetchCourseDetail(groupSlug: string, courseSlug: string): Promise<CourseDetail> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses/${courseSlug}`);
  return response.data;
}

export async function updateCourse(groupSlug: string, courseSlug: string, data: Partial<CourseFormData>): Promise<CourseDetail> {
  const response = await axiosInstance.patch(`/api/earthlab/${groupSlug}/courses/${courseSlug}`, data);
  return response.data;
}

export async function deleteCourse(groupSlug: string, courseSlug: string): Promise<void> {
  await axiosInstance.delete(`/api/earthlab/${groupSlug}/courses/${courseSlug}`);
}

// ============================================================================
// Lesson CRUD
// ============================================================================

export async function fetchGroupLessons(groupSlug: string): Promise<LessonListItem[]> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/lessons`);
  return response.data;
}

export async function createLesson(groupSlug: string, data: LessonFormData): Promise<LessonListItem> {
  const response = await axiosInstance.post(`/api/earthlab/${groupSlug}/lessons`, data);
  return response.data;
}

export async function fetchLessonDetail(groupSlug: string, lessonSlug: string): Promise<LessonDetail> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/lessons/${lessonSlug}`);
  return response.data;
}

export async function updateLesson(groupSlug: string, lessonSlug: string, data: Partial<LessonFormData>): Promise<LessonDetail> {
  const response = await axiosInstance.patch(`/api/earthlab/${groupSlug}/lessons/${lessonSlug}`, data);
  return response.data;
}

export async function deleteLesson(groupSlug: string, lessonSlug: string): Promise<void> {
  await axiosInstance.delete(`/api/earthlab/${groupSlug}/lessons/${lessonSlug}`);
}

// ============================================================================
// Course Items (Outline)
// ============================================================================

export async function addCourseItem(
  groupSlug: string,
  courseSlug: string,
  data: { content_type: string; content_id: string; section_title?: string }
): Promise<CourseItemSummary> {
  const response = await axiosInstance.post(`/api/earthlab/${groupSlug}/courses/${courseSlug}/items`, data);
  return response.data;
}

export async function removeCourseItem(
  groupSlug: string,
  courseSlug: string,
  itemId: string
): Promise<void> {
  await axiosInstance.delete(`/api/earthlab/${groupSlug}/courses/${courseSlug}/items/${itemId}`);
}

export async function reorderCourseItems(
  groupSlug: string,
  courseSlug: string,
  items: { id: string; position: number }[]
): Promise<void> {
  await axiosInstance.post(`/api/earthlab/${groupSlug}/courses/${courseSlug}/items/reorder`, { items });
}

export async function fetchAvailableContent(
  groupSlug: string
): Promise<{ lessons: LessonListItem[]; collections: { id: string; title: string; slug: string; scope: string }[] }> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/available-content`);
  return response.data;
}

// ============================================================================
// Participant (the learner's side): my courses, a cohort's weeks, progress
// ============================================================================

export type ProgressStatus = "not_started" | "in_progress" | "completed";

export interface MyEnrollment {
  enrollment_id: string;
  enrollment_status: string;
  group: { slug: string; title: string } | null;
  course: { id: string; title: string; slug: string; summary: string };
  cohort: { id: string; title: string; status: string; start_date: string | null; end_date: string | null };
  modules_total: number;
  modules_completed: number;
}

export interface LearnerLessonRow {
  id: string;
  slug: string;
  title: string;
  summary: string;
  estimated_duration: number | null;
  status: ProgressStatus;
}

export interface CohortLesson {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  tiptap_json: Record<string, unknown> | null;
  estimated_duration: number | null;
  module: { id: string; title: string };
  status: ProgressStatus;
  previous: { slug: string; title: string } | null;
  next: { slug: string; title: string } | null;
}

export interface LearnerModule {
  id: string;
  title: string;
  order_index: number;
  summary: string | null;
  audience: string | null;
  expectations: string[];
  span: string | null;
  effort_hours: number | null;
  status: ProgressStatus;
  started_at: string | null;
  completed_at: string | null;
  lessons: LearnerLessonRow[];
}

/** One visible item of a Course Packet (instructor handouts and syllabus), as a learner lists it. */
export interface PacketItem {
  id: number;
  kind: 'folder' | 'document' | 'file';
  title: string;
  order_index: number;
  parent_id: number | null;
  section_title: string;
  notes: string;
  document_id?: string;
  file_id?: string;
}

export interface PacketSummary { collection_id: string | null; item_count: number; all_item_count?: number }

export interface PacketDocument { id: string; title: string; summary: string; body_json: unknown }

export interface CohortLearn {
  group: { slug: string; title: string };
  course: {
    id: string; title: string; slug: string; summary: string; body: string;
    learning_objectives: string[]; estimated_duration: number | null;
  };
  cohort: {
    id: string; title: string; status: string; start_date: string | null; end_date: string | null;
    forum_slug: string | null;
  };
  enrollment: { id: string; status: string };
  packet: PacketItem[];
  modules: LearnerModule[];
  modules_total: number;
  modules_completed: number;
  next_module_id: string | null;
}

/** A steward's preview of a course as a learner sees it (no enrolment, no progress). */
export interface CoursePreviewLearn extends Omit<CohortLearn, 'cohort' | 'enrollment'> {
  cohort: { id: null; title: string; status: null; start_date: null; end_date: null; forum_slug: null };
  enrollment: null;
  preview: { course_status: string; hidden_lessons: number };
}

export interface ModuleProgressResult {
  module_id: string;
  status: ProgressStatus;
  started_at: string | null;
  completed_at: string | null;
  modules_total: number;
  modules_completed: number;
}

export async function fetchMyEnrollments(): Promise<MyEnrollment[]> {
  const response = await axiosInstance.get("/api/earthlab/me/enrollments");
  return response.data;
}

export async function fetchCohortLearn(groupSlug: string, courseSlug: string, cohortId: string): Promise<CohortLearn> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/learn`);
  return response.data;
}

export async function fetchCoursePreviewLearn(groupSlug: string, courseSlug: string): Promise<CoursePreviewLearn> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses/${courseSlug}/preview/learn`);
  return response.data;
}

/** Steward: the Course's Packet collection id (null until opened) and counts. */
export async function fetchCoursePacket(groupSlug: string, courseSlug: string): Promise<PacketSummary> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses/${courseSlug}/packet`);
  return response.data;
}

/** The Course's interview Dialogue (build plan unit D1). `enabled` is false unless the server turned it on for this Course. */
export interface CourseInterview {
  enabled: boolean;
  dialogue_id: string | null;
  /** "interview" or "prep" (build plan P1); null until the interview has been opened. */
  phase: CourseInterviewPhase | null;
  dialogue: Dialogue | null;
}
export type CourseInterviewPhase = "interview" | "prep";

/** Steward: the Course's interview Dialogue (null until it is opened). */
export async function fetchCourseInterview(groupSlug: string, courseSlug: string): Promise<CourseInterview> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses/${courseSlug}/interview`);
  return response.data;
}

/** Steward: open the interview, creating its Dialogue on first use. The turns then run on Atrium's Dialogue endpoints. */
export async function openCourseInterview(groupSlug: string, courseSlug: string): Promise<CourseInterview> {
  const response = await axiosInstance.post(`/api/earthlab/${groupSlug}/courses/${courseSlug}/interview`);
  return response.data;
}

/** Steward: set the interview's phase (either way); the author's button. Returns the same summary as the peek. */
export async function setCourseInterviewPhase(groupSlug: string, courseSlug: string, phase: CourseInterviewPhase): Promise<CourseInterview> {
  const response = await axiosInstance.post(`/api/earthlab/${groupSlug}/courses/${courseSlug}/interview/phase`, { phase });
  return response.data;
}

/** One file the interview agent changed in its own copy (build plan D2). `diff` is a unified diff; `truncated` when it was cut. */
export interface InterviewFileChange {
  file: string;
  status: "changed" | "added" | "removed";
  diff: string;
  truncated?: boolean;
}

/** What the agent changed: in each reply (`turns`, newest last) and staged in all, against the files as the copy was made (`staged`). */
export interface CourseInterviewChanges {
  /** false when the interview is read-only (staging is off on the server). */
  staging: boolean;
  staged: InterviewFileChange[];
  turns: { entry: string; changes: InterviewFileChange[] }[];
}

/** Steward: the changes the interview agent has staged in its copy. Nothing in the real folder has changed. */
export async function fetchCourseInterviewChanges(groupSlug: string, courseSlug: string): Promise<CourseInterviewChanges> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses/${courseSlug}/interview/changes`);
  return response.data;
}

/** The interview's folder as a tree: what the Course lists (drafted, or only named), what lies unplaced, what is set aside. */
export interface CourseInterviewOutline {
  enabled: boolean;
  course?: { title: string; file: string } | null;
  modules?: { title: string; file: string | null; state: "drafted" | "named"; lessons: { title: string; file: string }[] }[];
  unplaced?: { kind: "module" | "lesson"; title: string; file: string }[];
  set_aside?: { title: string; file: string }[];
  /** The folder the interview reads (inside Puddlejump) and the files in it. */
  folder?: string;
  file_count?: number;
  files?: string[];
}

/** Steward: the interview folder as an outline (read-only; `enabled` false when the interview is off for this Course). */
export async function fetchCourseInterviewOutline(groupSlug: string, courseSlug: string): Promise<CourseInterviewOutline> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses/${courseSlug}/interview/outline`);
  return response.data;
}

/** Steward: open the Packet, creating it on first use. */
export async function openCoursePacket(groupSlug: string, courseSlug: string): Promise<PacketSummary> {
  const response = await axiosInstance.post(`/api/earthlab/${groupSlug}/courses/${courseSlug}/packet`);
  return response.data;
}

export async function fetchPacketDocument(
  groupSlug: string, courseSlug: string, cohortId: string, pieceId: string,
): Promise<PacketDocument> {
  const response = await axiosInstance.get(
    `/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/packet/documents/${pieceId}`);
  return response.data;
}

export async function downloadPacketFile(
  groupSlug: string, courseSlug: string, cohortId: string, fileId: string,
): Promise<{ blob: Blob; filename: string | null }> {
  const response = await axiosInstance.get(
    `/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/packet/files/${fileId}/download`,
    { responseType: 'blob' });
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(String(response.headers?.['content-disposition'] ?? ''));
  return { blob: response.data, filename: match ? decodeURIComponent(match[1]) : null };
}

export async function setModuleProgress(
  groupSlug: string, courseSlug: string, cohortId: string, moduleId: string, status: ProgressStatus,
): Promise<ModuleProgressResult> {
  const response = await axiosInstance.post(
    `/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/modules/${moduleId}/progress`,
    { status },
  );
  return response.data;
}

// ============================================================================
// Steward: cohorts and who is in them
// ============================================================================

export interface CohortSummary {
  id: string;
  title: string;
  status: string;
  enrollment_policy: string;
  // null inherits the Course; effective_ is what actually applies.
  enrollment_eligibility: EnrollmentEligibility | null;
  effective_enrollment_eligibility: EnrollmentEligibility;
  start_date: string | null;
  end_date: string | null;
  max_enrollment: number | null;
  enrollment_count: number;
  created_at: string;
  forum_slug: string | null;
}

export interface CohortEnrollment {
  id: string;
  username: string;
  full_name: string;
  status: string;
  enrolled_at: string;
  modules_completed: number;
  modules_total: number;
}

export async function fetchCohorts(groupSlug: string, courseSlug: string): Promise<CohortSummary[]> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts`);
  return response.data;
}

export async function createCohort(
  groupSlug: string, courseSlug: string,
  data: { title: string; status?: string; enrollment_policy?: string; start_date?: string | null; end_date?: string | null;
    with_forum?: boolean; enrollment_eligibility?: EnrollmentEligibility | null },
): Promise<CohortSummary> {
  const response = await axiosInstance.post(`/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts`, data);
  return response.data;
}

export async function updateCohort(
  groupSlug: string, courseSlug: string, cohortId: string,
  data: { title?: string; status?: string; enrollment_policy?: string; enrollment_eligibility?: EnrollmentEligibility | null },
): Promise<CohortSummary> {
  const response = await axiosInstance.patch(`/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}`, data);
  return response.data;
}

export async function addCohortForum(groupSlug: string, courseSlug: string, cohortId: string): Promise<{ forum_slug: string }> {
  const response = await axiosInstance.post(`/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/forum`);
  return response.data;
}

// Opting out archives the Forum; its posts stay.
export async function removeCohortForum(groupSlug: string, courseSlug: string, cohortId: string): Promise<void> {
  await axiosInstance.delete(`/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/forum`);
}

export async function fetchCohortEnrollments(groupSlug: string, courseSlug: string, cohortId: string): Promise<CohortEnrollment[]> {
  const response = await axiosInstance.get(`/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/enrollments`);
  return response.data;
}

export async function enrollMemberInCohort(
  groupSlug: string, courseSlug: string, cohortId: string, username: string,
): Promise<CohortEnrollment> {
  const response = await axiosInstance.post(
    `/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/enrollments`, { username },
  );
  return response.data;
}

export async function dropCohortEnrollment(
  groupSlug: string, courseSlug: string, cohortId: string, enrollmentId: string,
): Promise<CohortEnrollment> {
  const response = await axiosInstance.delete(
    `/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/enrollments/${enrollmentId}`,
  );
  return response.data;
}

export async function fetchCohortLesson(
  groupSlug: string, courseSlug: string, cohortId: string, lessonSlug: string,
): Promise<CohortLesson> {
  const response = await axiosInstance.get(
    `/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/lessons/${lessonSlug}`,
  );
  return response.data;
}

export async function setLessonProgress(
  groupSlug: string, courseSlug: string, cohortId: string, lessonSlug: string, status: ProgressStatus,
): Promise<{ lesson_slug: string; status: ProgressStatus; completed_at: string | null }> {
  const response = await axiosInstance.post(
    `/api/earthlab/${groupSlug}/courses/${courseSlug}/cohorts/${cohortId}/lessons/${lessonSlug}/progress`,
    { status },
  );
  return response.data;
}
