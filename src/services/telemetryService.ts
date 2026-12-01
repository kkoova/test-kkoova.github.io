import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import { DEFAULT_ROSTER, GroupRoster } from '../data/defaultRoster';
import {
  ALL_DEFAULT_QUESTIONS,
  FINAL_EXAM_QUESTIONS,
  Question,
  QUESTIONS,
  TestGradeResult,
} from '../data/questions';

export type ViolationType =
  | 'visibility_hidden'
  | 'window_blur'
  | 'fullscreen_exit'
  | 'context_menu'
  | 'devtools_shortcut'
  | 'automation_detected'
  | 'devtools_opened'
  | 'copy_attempt';

export interface ViolationEvent {
  id: string;
  sessionId: string;
  studentName: string;
  group: string;
  type: ViolationType;
  label: string;
  questionNumber: number;
  timestamp: string;
  createdAtMs: number;
}

export interface GroupTestSchedule {
  assigned: boolean;
  scheduledAt: string;
  unlocked: boolean;
}

export interface TestDefinition {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  questionIds: number[];
  isUnlocked: boolean;
  defaultScheduledAt: string;
  groupSchedules: Record<string, GroupTestSchedule>;
}

export interface StudentSession {
  id: string;
  studentName: string;
  group: string;
  githubUid?: string | null;
  testId?: string;
  testTitle?: string;
  durationMinutes?: number;
  deadlineMs?: number | null;
  timedOut?: boolean;
  status: 'in_progress' | 'violation_paused' | 'completed';
  currentQuestion: number;
  totalQuestions: number;
  answeredCount: number;
  violationsCount: number;
  violations: ViolationEvent[];
  score: number | null;
  percentage: number | null;
  gradeLabel: string | null;
  manualGrade5?: 2 | 3 | 4 | 5 | null;
  gradeEditedByTeacher?: boolean;
  startedAtMs: number;
  updatedAtMs: number;
  completedAtMs: number | null;
  sectionBreakdown?: TestGradeResult['sectionBreakdown'];
  details?: TestGradeResult['details'];
}

export type SyncStatus = 'connecting' | 'connected' | 'permission_denied' | 'error';

export interface GroupDefenseDate {
  date: string;
  note: string;
}

export interface ProjectGuideConfig {
  semesterTitle: string;
  slidesRange: string;
  pitchDuration: string;
  overview: string;
  teacherNote: string;
  groupDates: Record<string, GroupDefenseDate>;
}

export type GradeValue = 2 | 3 | 4 | 5 | 'pass' | null;

export interface StudentGradeRecord {
  labs: GradeValue[];
  midtermTest: GradeValue;
  finalTest: GradeValue;
  projectDefense: GradeValue;
  attendance: number | null;
  manualSemesterGrade?: string | null;
  note?: string;
}

export interface GradebookConfig {
  semesterLabel: string;
  labsCount: number;
  attendanceThreshold: number;
  midtermTestId: string;
  finalTestId: string;
  records: Record<string, StudentGradeRecord>;
}

export interface StudentSemesterSummary {
  labsCompleted: number;
  labsTotal: number;
  midtermPassed: boolean;
  defensePassed: boolean;
  attendanceKnown: boolean;
  needsFinalTest: boolean | null;
  finalTestPassed: boolean;
  numericAverage: number | null;
  missingItems: string[];
  isEligibleForPass: boolean;
  semesterGradeShort: string;
  semesterGradeLabel: string;
  isManualOverride: boolean;
}

export const DEFAULT_GRADEBOOK: GradebookConfig = {
  semesterLabel: 'Зимний семестр (1 семестр)',
  labsCount: 6,
  attendanceThreshold: 75,
  midtermTestId: 'godot-core-1',
  finalTestId: 'godot-final-1',
  records: {},
};

export const DEFAULT_PROJECT_GUIDE: ProjectGuideConfig = {
  semesterTitle: 'Итоговая защита проекта · 1 семестр',
  slidesRange: '8–10 слайдов',
  pitchDuration: '5–7 мин доклад + 2–3 мин вопросы',
  overview:
    'В конце 1 семестра каждый студент (или мини-команда) представляет идею собственного мобильного приложения или игры и демонстрирует первые рабочие наработки: прототип сцен, макеты экранов и базовую логику.',
  teacherNote:
    'На защите в 1 семестре оцениваются ясность идеи, продуманность пользовательского сценария, качество оформления презентации и наличие первых наработок (скриншоты, прототип или эскизы). Готовая финальная игра не требуется — важен уверенный старт и план на 2 семестр.',
  groupDates: {},
};

const LOCAL_SESSIONS_KEY = 'godot_test_local_sessions_v1';
const LOCAL_VIOLATIONS_KEY = 'godot_test_local_violations_v1';
const LOCAL_ROSTER_KEY = 'godot_test_local_roster_v1';
const LOCAL_TESTS_KEY = 'godot_test_local_configs_v1';
const LOCAL_PROJECT_GUIDE_KEY = 'godot_project_guide_v1';
const LOCAL_QUESTIONS_KEY = 'godot_test_local_questions_v1';
const LOCAL_GRADEBOOK_KEY = 'godot_gradebook_v1';
const LOCAL_FINAL_QUESTIONS_SEEDED_KEY = 'godot_final_questions_seeded_v1';
const LOCAL_FINAL_TEST_SEEDED_KEY = 'godot_final_test_seeded_v1';
const CHANNEL_NAME = 'godot_test_telemetry_v1';

export const DEFAULT_TESTS: TestDefinition[] = [
  {
    id: 'godot-core-1',
    title: 'Базовый контроль: Godot Engine 4',
    description:
      '27 практических заданий по иерархии узлов, GDScript, физике 2D, сигналам и интерфейсу.',
    durationMinutes: 25,
    questionIds: QUESTIONS.map((q) => q.id),
    isUnlocked: false,
    defaultScheduledAt: '',
    groupSchedules: {},
  },
  {
    id: 'godot-final-1',
    title: 'Итоговый тест: Godot Engine 4 (50 вопросов)',
    description:
      '50 заданий по темам курса: интерфейс (UI), персонаж и карта, инвентарь и ресурсы, мобильные сохранения, сетевая игра и основы 3D.',
    durationMinutes: 45,
    questionIds: FINAL_EXAM_QUESTIONS.map((q) => q.id),
    isUnlocked: false,
    defaultScheduledAt: '',
    groupSchedules: {},
  },
];

let broadcastChannel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return null;
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
  }
  return broadcastChannel;
}

function readLocalSessions(): Record<string, StudentSession> {
  try {
    const raw = localStorage.getItem(LOCAL_SESSIONS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeLocalSession(session: StudentSession) {
  try {
    const all = readLocalSessions();
    all[session.id] = session;
    localStorage.setItem(LOCAL_SESSIONS_KEY, JSON.stringify(all));
    getChannel()?.postMessage({ kind: 'session_update', session });
  } catch {
    // ignore storage quota errors
  }
}

function removeLocalSession(sessionId: string) {
  try {
    const all = readLocalSessions();
    delete all[sessionId];
    localStorage.setItem(LOCAL_SESSIONS_KEY, JSON.stringify(all));

    const vRaw = localStorage.getItem(LOCAL_VIOLATIONS_KEY);
    if (vRaw) {
      const vList: ViolationEvent[] = JSON.parse(vRaw);
      localStorage.setItem(
        LOCAL_VIOLATIONS_KEY,
        JSON.stringify(vList.filter((v) => v.sessionId !== sessionId))
      );
    }
    getChannel()?.postMessage({ kind: 'session_delete', sessionId });
  } catch {
    // ignore
  }
}

function readLocalViolations(): ViolationEvent[] {
  try {
    const raw = localStorage.getItem(LOCAL_VIOLATIONS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function appendLocalViolation(event: ViolationEvent) {
  try {
    const list = readLocalViolations();
    const updated = [event, ...list].slice(0, 200);
    localStorage.setItem(LOCAL_VIOLATIONS_KEY, JSON.stringify(updated));
    getChannel()?.postMessage({ kind: 'violation_new', event });
  } catch {
    // ignore
  }
}

export function readLocalRoster(): GroupRoster[] {
  try {
    const raw = localStorage.getItem(LOCAL_ROSTER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return DEFAULT_ROSTER;
}

function writeLocalRoster(groups: GroupRoster[]) {
  try {
    localStorage.setItem(LOCAL_ROSTER_KEY, JSON.stringify(groups));
    getChannel()?.postMessage({ kind: 'roster_update', groups });
  } catch {
    // ignore
  }
}

function mergeDefaultTestConfigs(
  stored: TestDefinition[],
  alreadySeeded: boolean
): TestDefinition[] {
  const coreIds = QUESTIONS.map((q) => q.id);
  const finalIds = FINAL_EXAM_QUESTIONS.map((q) => q.id);

  const normalized = stored.map((t) => {
    if (t.id === 'godot-core-1' && (!t.questionIds || t.questionIds.length === 0)) {
      return { ...t, questionIds: coreIds };
    }
    if (t.id === 'godot-final-1' && (!t.questionIds || t.questionIds.length === 0)) {
      return { ...t, questionIds: finalIds };
    }
    return t;
  });

  if (!alreadySeeded && !normalized.some((t) => t.id === 'godot-final-1')) {
    normalized.push(DEFAULT_TESTS[1]);
  }
  return normalized;
}

export function readLocalTestConfigs(): TestDefinition[] {
  try {
    const raw = localStorage.getItem(LOCAL_TESTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const seeded = localStorage.getItem(LOCAL_FINAL_TEST_SEEDED_KEY) === '1';
        const merged = mergeDefaultTestConfigs(parsed as TestDefinition[], seeded);
        if (!seeded) {
          localStorage.setItem(LOCAL_TESTS_KEY, JSON.stringify(merged));
          localStorage.setItem(LOCAL_FINAL_TEST_SEEDED_KEY, '1');
        }
        return merged;
      }
    }
  } catch {
    // fallback
  }
  return DEFAULT_TESTS;
}

function writeLocalTestConfigs(tests: TestDefinition[]) {
  try {
    localStorage.setItem(LOCAL_TESTS_KEY, JSON.stringify(tests));
    localStorage.setItem(LOCAL_FINAL_TEST_SEEDED_KEY, '1');
    getChannel()?.postMessage({ kind: 'tests_update', tests });
  } catch {
    // ignore
  }
}

export function formatScheduledDateRu(isoStr: string): string {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return isoStr;
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export function getTestGroupAccess(
  test: TestDefinition,
  groupName: string
): { allowed: boolean; scheduledAt: string; reason: string } {
  const gs = test.groupSchedules?.[groupName];
  const scheduledAt = gs?.scheduledAt || test.defaultScheduledAt || '';

  if (test.isUnlocked || gs?.unlocked) {
    return {
      allowed: true,
      scheduledAt,
      reason: 'Доступ открыт преподавателем',
    };
  }

  if (scheduledAt) {
    return {
      allowed: false,
      scheduledAt,
      reason: `Тест для группы «${groupName}» назначен на ${formatScheduledDateRu(scheduledAt)}. Переход закрыт до разблокировки преподавателем.`,
    };
  }

  return {
    allowed: false,
    scheduledAt: '',
    reason: `Тест для группы «${groupName}» пока заблокирован преподавателем.`,
  };
}

export function hasAnyUnlockedAccess(test: TestDefinition): boolean {
  if (test.isUnlocked) return true;
  const schedules = Object.values(test.groupSchedules || {});
  return schedules.some((gs) => gs.unlocked);
}

export async function createOrStartSession(params: {
  studentName: string;
  group: string;
  totalQuestions: number;
  githubUid?: string | null;
  testId?: string;
  testTitle?: string;
  durationMinutes?: number;
  deadlineMs?: number | null;
}): Promise<StudentSession> {
  const now = Date.now();
  const id = `sess_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const session: StudentSession = {
    id,
    studentName: params.studentName,
    group: params.group,
    githubUid: params.githubUid || null,
    testId: params.testId || 'godot-core-1',
    testTitle: params.testTitle || 'Базовый контроль: Godot Engine 4',
    durationMinutes: params.durationMinutes ?? 25,
    deadlineMs: params.deadlineMs ?? null,
    timedOut: false,
    status: 'in_progress',
    currentQuestion: 1,
    totalQuestions: params.totalQuestions,
    answeredCount: 0,
    violationsCount: 0,
    violations: [],
    score: null,
    percentage: null,
    gradeLabel: null,
    startedAtMs: now,
    updatedAtMs: now,
    completedAtMs: null,
  };

  writeLocalSession(session);

  try {
    await setDoc(doc(db, 'godot_test_sessions', id), session);
  } catch (err) {
    console.warn('Firestore session write failed (local mirror active):', err);
  }

  return session;
}

export async function updateSessionProgress(
  session: StudentSession,
  patch: Partial<StudentSession>
): Promise<StudentSession> {
  const updated: StudentSession = {
    ...session,
    ...patch,
    updatedAtMs: Date.now(),
  };
  writeLocalSession(updated);

  try {
    await updateDoc(doc(db, 'godot_test_sessions', session.id), {
      ...patch,
      updatedAtMs: updated.updatedAtMs,
    });
  } catch (err) {
    console.warn('Firestore progress update failed:', err);
  }

  return updated;
}

export async function recordViolation(
  session: StudentSession,
  params: { type: ViolationType; label: string; questionNumber: number }
): Promise<{ updatedSession: StudentSession; event: ViolationEvent }> {
  const now = Date.now();
  const timeStr = new Date(now).toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  const event: ViolationEvent = {
    id: `viol_${now}_${Math.random().toString(36).slice(2, 7)}`,
    sessionId: session.id,
    studentName: session.studentName,
    group: session.group,
    type: params.type,
    label: params.label,
    questionNumber: params.questionNumber,
    timestamp: timeStr,
    createdAtMs: now,
  };

  const nextViolations = [event, ...session.violations];
  const updatedSession: StudentSession = {
    ...session,
    status: 'violation_paused',
    violationsCount: session.violationsCount + 1,
    violations: nextViolations,
    updatedAtMs: now,
  };

  writeLocalSession(updatedSession);
  appendLocalViolation(event);

  try {
    await Promise.all([
      updateDoc(doc(db, 'godot_test_sessions', session.id), {
        status: 'violation_paused',
        violationsCount: updatedSession.violationsCount,
        violations: nextViolations,
        updatedAtMs: now,
      }),
      setDoc(doc(db, 'godot_test_violations', event.id), event),
    ]);
  } catch (err) {
    console.warn('Firestore violation write failed:', err);
  }

  return { updatedSession, event };
}

export async function completeSession(
  session: StudentSession,
  result: TestGradeResult,
  opts?: { timedOut?: boolean; answeredCount?: number }
): Promise<StudentSession> {
  const now = Date.now();
  const timedOut = Boolean(opts?.timedOut);
  const finalAnswered = opts?.answeredCount ?? session.totalQuestions;
  const updatedSession: StudentSession = {
    ...session,
    status: 'completed',
    timedOut,
    currentQuestion: session.totalQuestions,
    answeredCount: finalAnswered,
    score: result.score,
    percentage: result.percentage,
    gradeLabel: result.gradeLabel,
    completedAtMs: now,
    updatedAtMs: now,
    sectionBreakdown: result.sectionBreakdown,
    details: result.details,
  };

  writeLocalSession(updatedSession);

  try {
    await updateDoc(doc(db, 'godot_test_sessions', session.id), {
      status: 'completed',
      timedOut,
      currentQuestion: session.totalQuestions,
      answeredCount: finalAnswered,
      score: result.score,
      percentage: result.percentage,
      gradeLabel: result.gradeLabel,
      completedAtMs: now,
      updatedAtMs: now,
      sectionBreakdown: result.sectionBreakdown,
      details: result.details,
    });
  } catch (err) {
    console.warn('Firestore completion write failed:', err);
  }

  return updatedSession;
}

export async function removeSession(sessionId: string): Promise<void> {
  removeLocalSession(sessionId);
  try {
    await deleteDoc(doc(db, 'godot_test_sessions', sessionId));
  } catch (err) {
    console.warn('Firestore delete session failed:', err);
  }
}

export function grade5ToLabel(grade: 2 | 3 | 4 | 5): string {
  if (grade === 5) return 'Отлично (5)';
  if (grade === 4) return 'Хорошо (4)';
  if (grade === 3) return 'Удовлетворительно (3)';
  return 'Неудовлетворительно (2)';
}

export function getSessionEffectiveGrade5(session: StudentSession): 2 | 3 | 4 | 5 | null {
  if (session.status !== 'completed') return null;
  if (
    session.manualGrade5 === 5 ||
    session.manualGrade5 === 4 ||
    session.manualGrade5 === 3 ||
    session.manualGrade5 === 2
  ) {
    return session.manualGrade5;
  }
  const label = session.gradeLabel || '';
  if (label.includes('(5)')) return 5;
  if (label.includes('(4)')) return 4;
  if (label.includes('(3)')) return 3;
  if (label.includes('(2)') || label === 'Не зачтено') return 2;
  if (session.percentage !== null && session.percentage !== undefined) {
    return percentageToGrade5(session.percentage);
  }
  return null;
}

export async function updateSessionGrade(
  session: StudentSession,
  params: {
    grade5: 2 | 3 | 4 | 5;
    score?: number | null;
    percentage?: number | null;
  }
): Promise<StudentSession> {
  const now = Date.now();
  const nextScore = params.score !== undefined ? params.score : session.score;
  const nextPct = params.percentage !== undefined ? params.percentage : session.percentage;
  const nextLabel = grade5ToLabel(params.grade5);

  const updated: StudentSession = {
    ...session,
    score: nextScore,
    percentage: nextPct,
    gradeLabel: nextLabel,
    manualGrade5: params.grade5,
    gradeEditedByTeacher: true,
    updatedAtMs: now,
  };

  writeLocalSession(updated);

  try {
    await setDoc(
      doc(db, 'godot_test_sessions', session.id),
      {
        score: nextScore,
        percentage: nextPct,
        gradeLabel: nextLabel,
        manualGrade5: params.grade5,
        gradeEditedByTeacher: true,
        updatedAtMs: now,
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Firestore session grade update failed:', err);
  }

  return updated;
}

export async function saveRoster(groups: GroupRoster[]): Promise<void> {
  writeLocalRoster(groups);
  try {
    await setDoc(doc(db, 'godot_test_config', 'roster'), {
      groups,
      updatedAtMs: Date.now(),
    });
  } catch (err) {
    console.warn('Firestore roster save failed:', err);
    throw err;
  }
}

export function subscribeRoster(
  onUpdate: (groups: GroupRoster[]) => void
): () => void {
  onUpdate(readLocalRoster());

  const unsubFirestore = onSnapshot(
    doc(db, 'godot_test_config', 'roster'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data?.groups) && data.groups.length > 0) {
          writeLocalRoster(data.groups);
          onUpdate(data.groups);
        }
      }
    },
    (err) => {
      console.warn('Firestore roster snapshot error:', err.code);
    }
  );

  const ch = getChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'roster_update' && Array.isArray(ev.data.groups)) {
      onUpdate(ev.data.groups);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_ROSTER_KEY) {
      onUpdate(readLocalRoster());
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export async function saveTestConfigs(tests: TestDefinition[]): Promise<void> {
  writeLocalTestConfigs(tests);
  try {
    await setDoc(doc(db, 'godot_test_config', 'tests'), {
      tests,
      finalTestSeeded: true,
      updatedAtMs: Date.now(),
    });
  } catch (err) {
    console.warn('Firestore tests config save failed:', err);
    throw err;
  }
}

export function subscribeTestConfigs(
  onUpdate: (tests: TestDefinition[]) => void
): () => void {
  onUpdate(readLocalTestConfigs());

  const unsubFirestore = onSnapshot(
    doc(db, 'godot_test_config', 'tests'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (Array.isArray(data?.tests) && data.tests.length > 0) {
          const seeded = Boolean(data?.finalTestSeeded);
          const merged = mergeDefaultTestConfigs(data.tests as TestDefinition[], seeded);
          writeLocalTestConfigs(merged);
          onUpdate(merged);
        }
      }
    },
    (err) => {
      console.warn('Firestore tests snapshot error:', err.code);
    }
  );

  const ch = getChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'tests_update' && Array.isArray(ev.data.tests)) {
      onUpdate(ev.data.tests);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_TESTS_KEY) {
      onUpdate(readLocalTestConfigs());
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export function readLocalProjectGuide(): ProjectGuideConfig {
  try {
    const raw = localStorage.getItem(LOCAL_PROJECT_GUIDE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return { ...DEFAULT_PROJECT_GUIDE, ...parsed };
      }
    }
  } catch {
    // fallback
  }
  return DEFAULT_PROJECT_GUIDE;
}

function writeLocalProjectGuide(guide: ProjectGuideConfig) {
  try {
    localStorage.setItem(LOCAL_PROJECT_GUIDE_KEY, JSON.stringify(guide));
    getChannel()?.postMessage({ kind: 'project_guide_update', guide });
  } catch {
    // ignore
  }
}

export async function saveProjectGuide(guide: ProjectGuideConfig): Promise<void> {
  writeLocalProjectGuide(guide);
  try {
    await setDoc(doc(db, 'godot_test_config', 'project_guide'), {
      ...guide,
      updatedAtMs: Date.now(),
    });
  } catch (err) {
    console.warn('Firestore project guide save failed:', err);
    throw err;
  }
}

export function subscribeProjectGuide(
  onUpdate: (guide: ProjectGuideConfig) => void
): () => void {
  onUpdate(readLocalProjectGuide());

  const unsubFirestore = onSnapshot(
    doc(db, 'godot_test_config', 'project_guide'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<ProjectGuideConfig>;
        const merged: ProjectGuideConfig = {
          ...DEFAULT_PROJECT_GUIDE,
          ...data,
          groupDates: data.groupDates || {},
        };
        writeLocalProjectGuide(merged);
        onUpdate(merged);
      }
    },
    (err) => {
      console.warn('Firestore project guide snapshot error:', err.code);
    }
  );

  const ch = getChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'project_guide_update' && ev.data.guide) {
      onUpdate(ev.data.guide);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_PROJECT_GUIDE_KEY) {
      onUpdate(readLocalProjectGuide());
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

function mergeFinalQuestionsOnce(
  stored: Question[],
  alreadySeeded: boolean
): Question[] {
  const hasAnyFinal = stored.some((q) => q.id >= 101 && q.id <= 150);
  if (alreadySeeded || hasAnyFinal) return stored;
  const existingIds = new Set(stored.map((q) => q.id));
  const additions = FINAL_EXAM_QUESTIONS.filter((q) => !existingIds.has(q.id));
  return additions.length > 0 ? [...stored, ...additions] : stored;
}

export function readLocalQuestions(): Question[] {
  try {
    const raw = localStorage.getItem(LOCAL_QUESTIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const seeded = localStorage.getItem(LOCAL_FINAL_QUESTIONS_SEEDED_KEY) === '1';
        const merged = mergeFinalQuestionsOnce(parsed as Question[], seeded);
        if (!seeded) {
          localStorage.setItem(LOCAL_QUESTIONS_KEY, JSON.stringify(merged));
          localStorage.setItem(LOCAL_FINAL_QUESTIONS_SEEDED_KEY, '1');
        }
        return merged;
      }
    }
  } catch {
    // fallback
  }
  return ALL_DEFAULT_QUESTIONS;
}

function writeLocalQuestions(questions: Question[]) {
  try {
    localStorage.setItem(LOCAL_QUESTIONS_KEY, JSON.stringify(questions));
    localStorage.setItem(LOCAL_FINAL_QUESTIONS_SEEDED_KEY, '1');
    getChannel()?.postMessage({ kind: 'questions_update', questions });
  } catch {
    // ignore
  }
}

export async function saveQuestions(questions: Question[]): Promise<void> {
  writeLocalQuestions(questions);
  try {
    await setDoc(doc(db, 'godot_test_config', 'questions'), {
      questionsJson: JSON.stringify(questions),
      count: questions.length,
      finalExamSeeded: true,
      updatedAtMs: Date.now(),
    });
  } catch (err) {
    console.warn('Firestore questions save failed:', err);
    throw err;
  }
}

export function subscribeQuestions(
  onUpdate: (questions: Question[]) => void
): () => void {
  onUpdate(readLocalQuestions());

  const unsubFirestore = onSnapshot(
    doc(db, 'godot_test_config', 'questions'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (typeof data?.questionsJson === 'string') {
          try {
            const parsed = JSON.parse(data.questionsJson);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const seeded = Boolean(data?.finalExamSeeded);
              const merged = mergeFinalQuestionsOnce(parsed as Question[], seeded);
              writeLocalQuestions(merged);
              onUpdate(merged);
            }
          } catch {
            // ignore malformed JSON
          }
        }
      }
    },
    (err) => {
      console.warn('Firestore questions snapshot error:', err.code);
    }
  );

  const ch = getChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'questions_update' && Array.isArray(ev.data.questions)) {
      onUpdate(ev.data.questions);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_QUESTIONS_KEY) {
      onUpdate(readLocalQuestions());
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export function subscribeTelemetry(callbacks: {
  onSessions: (sessions: StudentSession[]) => void;
  onViolations: (violations: ViolationEvent[]) => void;
  onStatus: (status: SyncStatus) => void;
}): () => void {
  const mergeAndEmitLocal = () => {
    const localSessions = Object.values(readLocalSessions()).sort(
      (a, b) => b.updatedAtMs - a.updatedAtMs
    );
    const localViolations = readLocalViolations().sort(
      (a, b) => b.createdAtMs - a.createdAtMs
    );
    callbacks.onSessions(localSessions);
    callbacks.onViolations(localViolations);
  };

  mergeAndEmitLocal();

  let firestoreSessions: StudentSession[] = [];
  let firestoreViolations: ViolationEvent[] = [];

  const emitMerged = () => {
    const sessionMap = new Map<string, StudentSession>();
    for (const s of Object.values(readLocalSessions())) {
      sessionMap.set(s.id, s);
    }
    for (const s of firestoreSessions) {
      const existing = sessionMap.get(s.id);
      if (!existing || s.updatedAtMs >= existing.updatedAtMs) {
        sessionMap.set(s.id, s);
      }
    }
    const sortedSessions = Array.from(sessionMap.values()).sort(
      (a, b) => b.updatedAtMs - a.updatedAtMs
    );
    callbacks.onSessions(sortedSessions);

    const violMap = new Map<string, ViolationEvent>();
    for (const v of readLocalViolations()) violMap.set(v.id, v);
    for (const v of firestoreViolations) violMap.set(v.id, v);
    const sortedViolations = Array.from(violMap.values())
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 150);
    callbacks.onViolations(sortedViolations);
  };

  const sessionsQuery = query(
    collection(db, 'godot_test_sessions'),
    orderBy('updatedAtMs', 'desc'),
    limit(150)
  );
  const violationsQuery = query(
    collection(db, 'godot_test_violations'),
    orderBy('createdAtMs', 'desc'),
    limit(150)
  );

  const unsubSessions = onSnapshot(
    sessionsQuery,
    (snap) => {
      callbacks.onStatus('connected');
      firestoreSessions = snap.docs.map((d) => d.data() as StudentSession);
      emitMerged();
    },
    (err) => {
      if (err.code === 'permission-denied') {
        callbacks.onStatus('permission_denied');
      } else {
        callbacks.onStatus('error');
      }
    }
  );

  const unsubViolations = onSnapshot(
    violationsQuery,
    (snap) => {
      firestoreViolations = snap.docs.map((d) => d.data() as ViolationEvent);
      emitMerged();
    },
    () => {
      // handled via sessions status
    }
  );

  const ch = getChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (
      ev.data?.kind === 'session_update' ||
      ev.data?.kind === 'session_delete' ||
      ev.data?.kind === 'violation_new'
    ) {
      emitMerged();
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_SESSIONS_KEY || ev.key === LOCAL_VIOLATIONS_KEY) {
      emitMerged();
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubSessions();
    unsubViolations();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export function makeGradebookKey(groupName: string, studentName: string): string {
  return `${groupName}::${studentName}`;
}

export function getDefaultStudentRecord(labsCount = 6): StudentGradeRecord {
  return {
    labs: Array.from({ length: labsCount }, () => null),
    midtermTest: null,
    finalTest: null,
    projectDefense: null,
    attendance: null,
    manualSemesterGrade: null,
    note: '',
  };
}

export function normalizeStudentRecord(
  rec: Partial<StudentGradeRecord> | undefined,
  labsCount = 6
): StudentGradeRecord {
  const base = getDefaultStudentRecord(labsCount);
  if (!rec) return base;
  const rawLabs = Array.isArray(rec.labs) ? rec.labs : [];
  const labs: GradeValue[] = Array.from({ length: labsCount }, (_, idx) =>
    rawLabs[idx] !== undefined ? rawLabs[idx] : null
  );
  return {
    labs,
    midtermTest: rec.midtermTest ?? null,
    finalTest: rec.finalTest ?? null,
    projectDefense: rec.projectDefense ?? null,
    attendance:
      typeof rec.attendance === 'number' && !Number.isNaN(rec.attendance)
        ? Math.max(0, Math.min(100, Math.round(rec.attendance)))
        : null,
    manualSemesterGrade: rec.manualSemesterGrade ?? null,
    note: rec.note ?? '',
  };
}

export function isPassingGrade(val: GradeValue): boolean {
  return val === 5 || val === 4 || val === 3 || val === 'pass';
}

export function formatGradeValue(val: GradeValue): string {
  if (val === 'pass') return 'Зачёт';
  if (val === null || val === undefined) return '—';
  return String(val);
}

export function percentageToGrade5(pct: number): 5 | 4 | 3 | 2 {
  if (pct >= 85) return 5;
  if (pct >= 70) return 4;
  if (pct >= 50) return 3;
  return 2;
}

export function computeStudentSemesterSummary(
  rawRecord: Partial<StudentGradeRecord> | undefined,
  config: GradebookConfig
): StudentSemesterSummary {
  const labsTotal = Math.max(1, config.labsCount || 6);
  const record = normalizeStudentRecord(rawRecord, labsTotal);

  const labsCompleted = record.labs.filter((v) => isPassingGrade(v)).length;
  const midtermPassed = isPassingGrade(record.midtermTest);
  const defensePassed = isPassingGrade(record.projectDefense);

  const attendanceKnown = record.attendance !== null;
  const needsFinalTest =
    record.attendance === null ? null : record.attendance < (config.attendanceThreshold ?? 75);
  const finalTestPassed = isPassingGrade(record.finalTest);

  const numericGrades: number[] = [];
  for (const l of record.labs) {
    if (typeof l === 'number') numericGrades.push(l);
  }
  if (typeof record.midtermTest === 'number') numericGrades.push(record.midtermTest);
  if (needsFinalTest === true && typeof record.finalTest === 'number') {
    numericGrades.push(record.finalTest);
  }
  if (typeof record.projectDefense === 'number') numericGrades.push(record.projectDefense);

  const numericAverage =
    numericGrades.length > 0
      ? Math.round((numericGrades.reduce((a, b) => a + b, 0) / numericGrades.length) * 100) / 100
      : null;

  const missingItems: string[] = [];
  if (labsCompleted < labsTotal) {
    missingItems.push(`Лаб. работы (${labsCompleted}/${labsTotal})`);
  }
  if (!midtermPassed) {
    missingItems.push('Промеж. тест');
  }
  if (needsFinalTest === true && !finalTestPassed) {
    missingItems.push('Итоговый тест');
  }
  if (!defensePassed) {
    missingItems.push('Предзащита проекта');
  }
  if (!attendanceKnown) {
    missingItems.push('Посещаемость');
  }

  const isEligibleForPass =
    labsCompleted === labsTotal &&
    midtermPassed &&
    defensePassed &&
    attendanceKnown &&
    (needsFinalTest === false || finalTestPassed);

  const hasAnyEntry =
    labsCompleted > 0 ||
    record.labs.some((v) => v !== null) ||
    record.midtermTest !== null ||
    record.finalTest !== null ||
    record.projectDefense !== null ||
    attendanceKnown;

  let semesterGradeShort = '—';
  let semesterGradeLabel = 'Нет данных';

  if (record.manualSemesterGrade) {
    const manual = record.manualSemesterGrade;
    semesterGradeShort = manual;
    if (manual === '5') semesterGradeLabel = 'Отлично (5)';
    else if (manual === '4') semesterGradeLabel = 'Хорошо (4)';
    else if (manual === '3') semesterGradeLabel = 'Удовлетворительно (3)';
    else if (manual === '2') semesterGradeLabel = 'Неудовлетворительно (2)';
    else semesterGradeLabel = manual;
    return {
      labsCompleted,
      labsTotal,
      midtermPassed,
      defensePassed,
      attendanceKnown,
      needsFinalTest,
      finalTestPassed,
      numericAverage,
      missingItems,
      isEligibleForPass,
      semesterGradeShort,
      semesterGradeLabel,
      isManualOverride: true,
    };
  }

  if (isEligibleForPass) {
    if (numericAverage !== null) {
      const rounded = Math.max(3, Math.min(5, Math.round(numericAverage)));
      semesterGradeShort = String(rounded);
      if (rounded === 5) semesterGradeLabel = 'Отлично (5)';
      else if (rounded === 4) semesterGradeLabel = 'Хорошо (4)';
      else semesterGradeLabel = 'Удовлетворительно (3)';
    } else {
      semesterGradeShort = 'Зачёт';
      semesterGradeLabel = 'Зачёт';
    }
  } else if (hasAnyEntry) {
    semesterGradeShort = 'Долг';
    semesterGradeLabel = 'Незачёт (есть долги)';
  }

  return {
    labsCompleted,
    labsTotal,
    midtermPassed,
    defensePassed,
    attendanceKnown,
    needsFinalTest,
    finalTestPassed,
    numericAverage,
    missingItems,
    isEligibleForPass,
    semesterGradeShort,
    semesterGradeLabel,
    isManualOverride: false,
  };
}

export function readLocalGradebook(): GradebookConfig {
  try {
    const raw = localStorage.getItem(LOCAL_GRADEBOOK_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          ...DEFAULT_GRADEBOOK,
          ...parsed,
          midtermTestId: parsed.midtermTestId || DEFAULT_GRADEBOOK.midtermTestId,
          finalTestId: parsed.finalTestId || DEFAULT_GRADEBOOK.finalTestId,
          records: parsed.records || {},
        };
      }
    }
  } catch {
    // fallback
  }
  return DEFAULT_GRADEBOOK;
}

function writeLocalGradebook(gradebook: GradebookConfig) {
  try {
    localStorage.setItem(LOCAL_GRADEBOOK_KEY, JSON.stringify(gradebook));
    getChannel()?.postMessage({ kind: 'gradebook_update', gradebook });
  } catch {
    // ignore
  }
}

export async function saveGradebook(gradebook: GradebookConfig): Promise<void> {
  writeLocalGradebook(gradebook);
  try {
    await setDoc(doc(db, 'godot_test_config', 'gradebook'), {
      gradebookJson: JSON.stringify(gradebook),
      updatedAtMs: Date.now(),
    });
  } catch (err) {
    console.warn('Firestore gradebook save failed:', err);
    throw err;
  }
}

export function subscribeGradebook(
  onUpdate: (gradebook: GradebookConfig) => void
): () => void {
  onUpdate(readLocalGradebook());

  const unsubFirestore = onSnapshot(
    doc(db, 'godot_test_config', 'gradebook'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (typeof data?.gradebookJson === 'string') {
          try {
            const parsed = JSON.parse(data.gradebookJson) as Partial<GradebookConfig>;
            const merged: GradebookConfig = {
              ...DEFAULT_GRADEBOOK,
              ...parsed,
              midtermTestId: parsed.midtermTestId || DEFAULT_GRADEBOOK.midtermTestId,
              finalTestId: parsed.finalTestId || DEFAULT_GRADEBOOK.finalTestId,
              records: parsed.records || {},
            };
            writeLocalGradebook(merged);
            onUpdate(merged);
          } catch {
            // ignore malformed JSON
          }
        }
      }
    },
    (err) => {
      console.warn('Firestore gradebook snapshot error:', err.code);
    }
  );

  const ch = getChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'gradebook_update' && ev.data.gradebook) {
      onUpdate(ev.data.gradebook);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_GRADEBOOK_KEY) {
      onUpdate(readLocalGradebook());
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

