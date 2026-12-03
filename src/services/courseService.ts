import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db } from '../firebase';
import { runBrowserLocalPrecheck } from './browserGodotInspector';
import type { GradeValue } from './telemetryService';

export interface Mission {
  id: string;
  title: string;
  subtitle: string;
  preview_img: string;
  godot_path: string;
  tutorial_url: string;
  steps: string[];
}

export interface LessonTreeNode {
  name: string;
  type: string;
  level: number;
}

export type LessonItem =
  | { type: 'text'; val: string }
  | { type: 'button'; text: string; url: string }
  | { type: 'config'; data: [string, string][] }
  | { type: 'tip'; val: string }
  | { type: 'instruction'; val: string }
  | { type: 'timer'; minutes: number; goals: string[] }
  | { type: 'grid'; items: string[] }
  | { type: 'tree'; nodes: LessonTreeNode[] }
  | { type: 'code'; title?: string; code: string }
  | { type: 'image'; url: string; caption?: string };

export interface LessonPhase {
  id: string;
  label: string;
  header: string;
  items: LessonItem[];
}

export interface LessonData {
  unit: string;
  title: string;
  phases: LessonPhase[];
}

export interface MissionSubmission {
  id: string;
  studentName: string;
  githubUid: string;
  repository: string;
  topicId: string;
  timestampMs: number;
}

export interface BonusSubmission {
  id: string;
  studentName: string;
  group: string;
  kind: 'quiz' | 'project';
  score?: number;
  total?: number;
  percentage?: number;
  gradeLabel: string;
  repoLink?: string;
  note?: string;
  timestampMs: number;
}

export interface BonusConfig {
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  showQuiz: boolean;
  quizTabLabel: string;
  showProject: boolean;
  projectTabLabel: string;
  projectBadge: string;
  projectTitle: string;
  projectSubtitle: string;
  projectRequirements: string[];
  showResultsToStudents: boolean;
}

export const DEFAULT_BONUS_CONFIG: BonusConfig = {
  heroBadge: 'Дополнительное задание на оценку',
  heroTitle: 'Заработать дополнительную «5» или закрыть долг',
  heroSubtitle:
    'Выберите формат: быстрый код-челлендж по Godot 4 прямо в браузере (автопроверка) или практическая доработка любой игры эффектами Game Feel. Результат сразу попадает преподавателю.',
  showQuiz: true,
  quizTabLabel: 'Код-челлендж (5 задач)',
  showProject: true,
  projectTabLabel: 'ТЗ на GitHub (Game Feel)',
  projectBadge: 'Практическое ТЗ · Бонус-оценка «5»',
  projectTitle: 'Миссия «Game Feel & Juice Pack» для любой вашей игры',
  projectSubtitle:
    'Возьмите любой свой проект из курса (Лабиринт, Кликер, Тетрис или Рыбалку) и добавьте 4 элемента «сочности» игры:',
  projectRequirements: [
    '1. Плавный отклик UI через create_tween() (пружинка при нажатии кнопок или появлении окна).',
    '2. Эффект тряски камеры (Camera Shake) или вспышки при важном событии / столкновении.',
    '3. Частицы (GPUParticles2D или CPUParticles2D) + минимум 2 звуковых эффекта через AudioStreamPlayer.',
    '4. Сохранение лучшего результата в user:// через ConfigFile или JSON, чтобы рекорд не сбрасывался после перезапуска.',
  ],
  showResultsToStudents: true,
};

export interface WheelSpinRecord {
  id: string;
  uid: string;
  userName: string;
  labName: string;
  tierId: string;
  tierLabel: string;
  won: boolean;
  outcomeText: string;
  dateKey: string;
  timestampMs: number;
}

export const DAILY_SPIN_LIMIT = 3;

export interface FeedbackEntry {
  id: string;
  studentName: string;
  githubUid: string;
  group?: string;
  feedback: string;
  timestampMs: number;
}

export interface GlobalTimerState {
  startTime: number;
  duration: number;
  goals: string[];
  isActive: boolean;
}

const LOCAL_SUBMISSIONS_KEY = 'mobile_godot_local_submissions_v1';
const LOCAL_FEEDBACK_KEY = 'mobile_godot_local_feedback_v1';
const LOCAL_MISSIONS_KEY = 'mobile_godot_custom_missions_v1';
const LOCAL_DOCS_KEY = 'mobile_godot_custom_docs_v1';
const LOCAL_BONUS_KEY = 'mobile_godot_bonus_submissions_v1';
const LOCAL_LAB_SUBMISSIONS_KEY = 'mobile_godot_lab_submissions_v1';
const LOCAL_BONUS_CONFIG_KEY = 'mobile_godot_bonus_config_v1';
const LOCAL_WHEEL_SPINS_KEY = 'mobile_godot_wheel_spins_v1';
const LOCAL_AI_SETTINGS_KEY = 'mobile_godot_ai_settings_v1';

export type AiProviderType = 'gemini' | 'gigachat' | 'openai_compat' | 'static_only';
export type AiCompatPreset = 'groq' | 'openrouter' | 'deepseek' | 'yandex';
export type GigaChatScope = 'GIGACHAT_API_PERS' | 'GIGACHAT_API_B2B' | 'GIGACHAT_API_CORP';

export interface AiPrecheckSettings {
  provider: AiProviderType;
  backendBaseUrl: string;
  gigachatScope: GigaChatScope;
  gigachatModel: string;
  compatPreset: AiCompatPreset;
  compatModel: string;
  studentPrecheckEnabled: boolean;
  aiThresholdPercent: number;
  customTeacherCriteria: string;
  updatedAtMs: number;
}

export interface ServerAiKeyStatus {
  serverReachable: boolean;
  gemini: boolean;
  gigachat: boolean;
  openaiCompat: boolean;
}

export const DEFAULT_AI_PRECHECK_SETTINGS: AiPrecheckSettings = {
  provider: 'gemini',
  backendBaseUrl: '',
  gigachatScope: 'GIGACHAT_API_PERS',
  gigachatModel: 'GigaChat',
  compatPreset: 'groq',
  compatModel: 'llama-3.3-70b-versatile',
  studentPrecheckEnabled: true,
  aiThresholdPercent: 70,
  customTeacherCriteria: '',
  updatedAtMs: 0,
};

export function normalizeBackendBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isLocalHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isHttps && !isLocalHttp) return '';
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

function normalizeAiSettings(raw: unknown): AiPrecheckSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const provider: AiProviderType =
    obj.provider === 'gigachat' ||
    obj.provider === 'openai_compat' ||
    obj.provider === 'static_only'
      ? obj.provider
      : 'gemini';
  const gigachatScope: GigaChatScope =
    obj.gigachatScope === 'GIGACHAT_API_B2B' || obj.gigachatScope === 'GIGACHAT_API_CORP'
      ? obj.gigachatScope
      : 'GIGACHAT_API_PERS';
  const compatPreset: AiCompatPreset =
    obj.compatPreset === 'openrouter' ||
    obj.compatPreset === 'deepseek' ||
    obj.compatPreset === 'yandex'
      ? obj.compatPreset
      : 'groq';

  const thresholdRaw = Number(obj.aiThresholdPercent);
  const aiThresholdPercent = Number.isFinite(thresholdRaw)
    ? Math.max(30, Math.min(95, Math.round(thresholdRaw)))
    : DEFAULT_AI_PRECHECK_SETTINGS.aiThresholdPercent;

  return {
    provider,
    backendBaseUrl: normalizeBackendBaseUrl(obj.backendBaseUrl),
    gigachatScope,
    gigachatModel:
      typeof obj.gigachatModel === 'string' && obj.gigachatModel.trim()
        ? obj.gigachatModel.trim().slice(0, 80)
        : DEFAULT_AI_PRECHECK_SETTINGS.gigachatModel,
    compatPreset,
    compatModel:
      typeof obj.compatModel === 'string' && obj.compatModel.trim()
        ? obj.compatModel.trim().slice(0, 120)
        : DEFAULT_AI_PRECHECK_SETTINGS.compatModel,
    studentPrecheckEnabled:
      typeof obj.studentPrecheckEnabled === 'boolean' ? obj.studentPrecheckEnabled : true,
    aiThresholdPercent,
    customTeacherCriteria:
      typeof obj.customTeacherCriteria === 'string'
        ? obj.customTeacherCriteria.slice(0, 600)
        : '',
    updatedAtMs: typeof obj.updatedAtMs === 'number' ? obj.updatedAtMs : 0,
  };
}

export function readLocalAiSettings(): AiPrecheckSettings {
  try {
    const raw = localStorage.getItem(LOCAL_AI_SETTINGS_KEY);
    return raw ? normalizeAiSettings(JSON.parse(raw)) : DEFAULT_AI_PRECHECK_SETTINGS;
  } catch {
    return DEFAULT_AI_PRECHECK_SETTINGS;
  }
}

function writeLocalAiSettings(settings: AiPrecheckSettings) {
  try {
    localStorage.setItem(LOCAL_AI_SETTINGS_KEY, JSON.stringify(settings));
    getCourseChannel()?.postMessage({ kind: 'ai_settings_update', settings });
  } catch {
    // ignore
  }
}

export function subscribeAiSettings(
  onUpdate: (settings: AiPrecheckSettings) => void
): () => void {
  onUpdate(readLocalAiSettings());

  const unsubFirestore = onSnapshot(
    doc(db, 'godot_test_config', 'ai_settings'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (typeof data?.configJson === 'string') {
          try {
            const parsed = normalizeAiSettings(JSON.parse(data.configJson));
            writeLocalAiSettings(parsed);
            onUpdate(parsed);
          } catch {
            // ignore
          }
        }
      }
    },
    () => {
      // keep local
    }
  );

  const ch = getCourseChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'ai_settings_update' && ev.data.settings) {
      onUpdate(normalizeAiSettings(ev.data.settings));
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_AI_SETTINGS_KEY) {
      onUpdate(readLocalAiSettings());
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export async function saveAiSettings(settings: AiPrecheckSettings): Promise<AiPrecheckSettings> {
  const normalized = normalizeAiSettings({ ...settings, updatedAtMs: Date.now() });
  writeLocalAiSettings(normalized);
  await setDoc(doc(db, 'godot_test_config', 'ai_settings'), {
    configJson: JSON.stringify(normalized),
    updatedAtMs: normalized.updatedAtMs,
  });
  return normalized;
}

export async function fetchServerAiKeyStatus(
  backendBaseUrl?: string
): Promise<ServerAiKeyStatus> {
  const base = normalizeBackendBaseUrl(backendBaseUrl);
  const endpoint = base ? `${base}/api/health` : '/api/health';
  try {
    const res = await fetch(endpoint, { cache: 'no-store' });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('application/json')) {
      return { serverReachable: false, gemini: false, gigachat: false, openaiCompat: false };
    }
    const data = (await res.json()) as {
      ok?: boolean;
      keys?: Partial<ServerAiKeyStatus>;
      aiConfigured?: boolean;
    };
    if (!data?.ok) {
      return { serverReachable: false, gemini: false, gigachat: false, openaiCompat: false };
    }
    return {
      serverReachable: true,
      gemini: Boolean(data?.keys?.gemini ?? data?.aiConfigured),
      gigachat: Boolean(data?.keys?.gigachat),
      openaiCompat: Boolean(data?.keys?.openaiCompat),
    };
  } catch {
    return { serverReachable: false, gemini: false, gigachat: false, openaiCompat: false };
  }
}

const COURSE_CHANNEL_NAME = 'mobile_godot_course_sync_v1';

let courseChannel: BroadcastChannel | null = null;
function getCourseChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return null;
  if (!courseChannel) {
    courseChannel = new BroadcastChannel(COURSE_CHANNEL_NAME);
  }
  return courseChannel;
}

function readLocalArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeLocalArray<T>(key: string, items: T[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function readLocalMissions(): Mission[] | null {
  try {
    const raw = localStorage.getItem(LOCAL_MISSIONS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocalMissions(missions: Mission[] | null) {
  try {
    if (missions === null) {
      localStorage.removeItem(LOCAL_MISSIONS_KEY);
    } else {
      localStorage.setItem(LOCAL_MISSIONS_KEY, JSON.stringify(missions));
    }
    getCourseChannel()?.postMessage({ kind: 'missions_update', missions });
  } catch {
    // ignore
  }
}

export function readLocalCustomDocs(): Record<string, LessonData> {
  try {
    const raw = localStorage.getItem(LOCAL_DOCS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalCustomDocs(docs: Record<string, LessonData>) {
  try {
    localStorage.setItem(LOCAL_DOCS_KEY, JSON.stringify(docs));
    getCourseChannel()?.postMessage({ kind: 'docs_update', docs });
  } catch {
    // ignore
  }
}

export async function fetchMissions(): Promise<Mission[]> {
  const res = await fetch('./data.json');
  if (!res.ok) {
    throw new Error('Не удалось загрузить список миссий (data.json)');
  }
  const data = await res.json();
  return Array.isArray(data?.missions) ? data.missions : [];
}

export function subscribeMissions(
  onUpdate: (missions: Mission[]) => void,
  onError?: (errMsg: string) => void
): () => void {
  let defaultMissions: Mission[] = [];
  let hasOverride = false;

  const localOverride = readLocalMissions();
  if (localOverride) {
    hasOverride = true;
    onUpdate(localOverride);
  }

  fetchMissions()
    .then((list) => {
      defaultMissions = list;
      if (!hasOverride && !readLocalMissions()) {
        onUpdate(list);
      }
    })
    .catch((err: Error) => {
      if (!hasOverride && onError) {
        onError(err.message);
      }
    });

  const unsubFirestore = onSnapshot(
    doc(db, 'godot_test_config', 'missions'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (typeof data?.missionsJson === 'string') {
          try {
            const parsed = JSON.parse(data.missionsJson);
            if (Array.isArray(parsed)) {
              hasOverride = true;
              writeLocalMissions(parsed);
              onUpdate(parsed);
              return;
            }
          } catch {
            // ignore
          }
        }
      }
    },
    () => {
      // keep local / default
    }
  );

  const ch = getCourseChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'missions_update') {
      if (Array.isArray(ev.data.missions)) {
        hasOverride = true;
        onUpdate(ev.data.missions);
      } else if (ev.data.missions === null && defaultMissions.length > 0) {
        hasOverride = false;
        onUpdate(defaultMissions);
      }
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_MISSIONS_KEY) {
      const m = readLocalMissions();
      if (m) {
        hasOverride = true;
        onUpdate(m);
      } else if (defaultMissions.length > 0) {
        hasOverride = false;
        onUpdate(defaultMissions);
      }
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export async function saveMissions(missions: Mission[]): Promise<void> {
  writeLocalMissions(missions);
  await setDoc(doc(db, 'godot_test_config', 'missions'), {
    missionsJson: JSON.stringify(missions),
    updatedAtMs: Date.now(),
  });
}

export async function resetMissionsToDefault(): Promise<Mission[]> {
  const defaults = await fetchMissions();
  writeLocalMissions(null);
  try {
    await deleteDoc(doc(db, 'godot_test_config', 'missions'));
  } catch {
    // ignore if rules block delete; fallback overwrite with defaults
    await setDoc(doc(db, 'godot_test_config', 'missions'), {
      missionsJson: JSON.stringify(defaults),
      updatedAtMs: Date.now(),
    }).catch(() => {});
  }
  return defaults;
}

export function subscribeCustomDocs(
  onUpdate: (docs: Record<string, LessonData>) => void
): () => void {
  onUpdate(readLocalCustomDocs());

  const unsubFirestore = onSnapshot(
    doc(db, 'godot_test_config', 'lesson_docs'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (typeof data?.docsJson === 'string') {
          try {
            const parsed = JSON.parse(data.docsJson);
            if (parsed && typeof parsed === 'object') {
              writeLocalCustomDocs(parsed);
              onUpdate(parsed);
            }
          } catch {
            // ignore
          }
        }
      }
    },
    () => {
      // keep local
    }
  );

  const ch = getCourseChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'docs_update' && ev.data.docs) {
      onUpdate(ev.data.docs);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_DOCS_KEY) {
      onUpdate(readLocalCustomDocs());
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export async function saveCustomDoc(docName: string, lesson: LessonData): Promise<void> {
  const current = readLocalCustomDocs();
  const next = { ...current, [docName]: lesson };
  writeLocalCustomDocs(next);
  await setDoc(doc(db, 'godot_test_config', 'lesson_docs'), {
    docsJson: JSON.stringify(next),
    updatedAtMs: Date.now(),
  });
}

export async function deleteCustomDoc(docName: string): Promise<void> {
  const current = readLocalCustomDocs();
  const next = { ...current };
  delete next[docName];
  writeLocalCustomDocs(next);
  await setDoc(doc(db, 'godot_test_config', 'lesson_docs'), {
    docsJson: JSON.stringify(next),
    updatedAtMs: Date.now(),
  });
}

export async function fetchLessonDoc(docName: string): Promise<LessonData> {
  const customDocs = readLocalCustomDocs();
  if (customDocs[docName]) {
    return customDocs[docName];
  }
  const res = await fetch(`./assets/docs/${docName}`);
  if (!res.ok) {
    throw new Error(`Методичка «${docName}» не найдена`);
  }
  return res.json();
}

function extractMillis(ts: unknown): number {
  if (!ts) return Date.now();
  if (typeof ts === 'number') return ts;
  if (typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function submitBonusAssignment(
  entry: Omit<BonusSubmission, 'id' | 'timestampMs'>
): Promise<BonusSubmission> {
  const record: BonusSubmission = {
    ...entry,
    id: `bonus_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestampMs: Date.now(),
  };

  const local = readLocalArray<BonusSubmission>(LOCAL_BONUS_KEY);
  const nextLocal = [record, ...local].slice(0, 150);
  writeLocalArray(LOCAL_BONUS_KEY, nextLocal);
  getCourseChannel()?.postMessage({ kind: 'bonus_update', items: nextLocal });

  try {
    await setDoc(doc(db, 'godot_bonus_submissions', record.id), record);
  } catch (err) {
    console.warn('Firestore bonus submission failed, saved locally:', err);
  }

  return record;
}

export function subscribeBonusSubmissions(
  onUpdate: (items: BonusSubmission[]) => void,
  onError?: (err: unknown) => void
): () => void {
  onUpdate(readLocalArray<BonusSubmission>(LOCAL_BONUS_KEY));

  const q = query(
    collection(db, 'godot_bonus_submissions'),
    orderBy('timestampMs', 'desc'),
    limit(150)
  );
  const unsubFirestore = onSnapshot(
    q,
    (snap) => {
      const remote = snap.docs.map((d) => d.data() as BonusSubmission);
      const map = new Map<string, BonusSubmission>();
      for (const l of readLocalArray<BonusSubmission>(LOCAL_BONUS_KEY)) map.set(l.id, l);
      for (const r of remote) map.set(r.id, r);
      const merged = Array.from(map.values()).sort((a, b) => b.timestampMs - a.timestampMs);
      onUpdate(merged);
    },
    (err) => {
      onError?.(err);
      onUpdate(readLocalArray<BonusSubmission>(LOCAL_BONUS_KEY));
    }
  );

  const ch = getCourseChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'bonus_update' && Array.isArray(ev.data.items)) {
      onUpdate(ev.data.items);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_BONUS_KEY) {
      onUpdate(readLocalArray<BonusSubmission>(LOCAL_BONUS_KEY));
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export async function deleteBonusSubmission(id: string): Promise<void> {
  const local = readLocalArray<BonusSubmission>(LOCAL_BONUS_KEY).filter((x) => x.id !== id);
  writeLocalArray(LOCAL_BONUS_KEY, local);
  getCourseChannel()?.postMessage({ kind: 'bonus_update', items: local });
  try {
    await deleteDoc(doc(db, 'godot_bonus_submissions', id));
  } catch {
    // ignore
  }
}

export interface LabAiReview {
  checkedAtMs: number;
  workKey: string;
  workLabel: string;
  sourceType: 'github' | 'zip' | 'zip_url';
  sourceLabel: string;
  projectName: string;
  tscnCount: number;
  gdCount: number;
  assetCount: number;
  commitCount: number | null;
  heuristicAiScore: number;
  heuristicFlags: string[];
  scenesSummaryShort: string[];
  preliminaryGrade: 2 | 3 | 4 | 5;
  aiLikelihoodPercent: number;
  aiVerdict: 'independent' | 'assisted' | 'likely_ai';
  aiSignals: string[];
  errors: string[];
  strengths: string[];
  sceneSummary: string;
  recommendation: 'submit' | 'rework';
  summary: string;
}

export type LabPrecheckResponse =
  | (LabAiReview & {
      ok: true;
      rejected: false;
      cached: boolean;
    })
  | {
      ok: false;
      rejected: true;
      code:
        | 'INVALID_INPUT'
        | 'UNSUPPORTED_CLOUD_LINK'
        | 'REPO_NOT_FOUND'
        | 'ARCHIVE_ERROR'
        | 'NOT_GODOT_PROJECT'
        | 'EMPTY_PROJECT';
      message: string;
      details?: string;
    }
  | {
      ok: false;
      rejected: false;
      error: string;
    };

export interface LabSubmission {
  id: string;
  studentName: string;
  authors?: string[];
  group: string;
  missionId?: string;
  workKey: string;
  workLabel: string;
  submissionUrl: string;
  archiveFileName?: string;
  submittedInMmis?: boolean;
  note: string;
  status: 'pending' | 'graded' | 'returned';
  assignedGrade?: GradeValue;
  teacherComment?: string;
  aiReview?: LabAiReview | null;
  submittedAtMs: number;
  reviewedAtMs?: number | null;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Не удалось прочитать выбранный файл.'));
    reader.readAsDataURL(file);
  });
}

export async function runLabPrecheck(params: {
  workKey: string;
  workLabel: string;
  submissionUrl?: string;
  archiveFile?: File | null;
}): Promise<LabPrecheckResponse> {
  const settings = readLocalAiSettings();

  if (params.archiveFile && params.archiveFile.size > 20 * 1024 * 1024) {
    return {
      ok: false,
      rejected: true,
      code: 'ARCHIVE_ERROR',
      message: 'Размер файла превышает 20 МБ.',
      details:
        'Удалите скрытую папку .godot внутри проекта перед упаковкой в .zip — она содержит кэш и весит десятки мегабайт.',
    };
  }

  if (settings.provider === 'static_only') {
    return runBrowserLocalPrecheck({
      ...params,
      settings,
    });
  }

  let archiveBase64: string | undefined;
  let archiveFileName: string | undefined;
  if (params.archiveFile) {
    archiveFileName = params.archiveFile.name;
    archiveBase64 = await fileToBase64(params.archiveFile);
  }

  const base = normalizeBackendBaseUrl(settings.backendBaseUrl);
  const endpoint = base ? `${base}/api/lab-precheck` : '/api/lab-precheck';

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workKey: params.workKey,
        workLabel: params.workLabel,
        submissionUrl: params.submissionUrl?.trim() || '',
        archiveBase64,
        archiveFileName,
      }),
    });

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    // On static hosts (like github.io), /api/lab-precheck returns 404/405 HTML page.
    if (res.status === 404 || res.status === 405 || !ct.includes('application/json')) {
      return runBrowserLocalPrecheck({
        ...params,
        settings,
        fallbackNote:
          'Сервер ИИ не подключён (статический хостинг без backend-прокси) — выполнена локальная структурная проверка сцен .tscn, скриптов .gd и эвристики прямо в браузере.',
      });
    }

    const data = (await res.json()) as LabPrecheckResponse;
    return data;
  } catch {
    if (!base) {
      return runBrowserLocalPrecheck({
        ...params,
        settings,
        fallbackNote:
          'Сервер ИИ недоступен — выполнена локальная структурная проверка проекта прямо в браузере.',
      });
    }
    return {
      ok: false,
      rejected: false,
      error: `Не удалось подключиться к серверу проверки (${base}). Проверьте URL сервера в админке или переключите режим на «Локально без ИИ».`,
    };
  }
}

export function getSubmissionAuthors(
  sub: Pick<LabSubmission, 'studentName' | 'authors'>
): string[] {
  const raw = Array.isArray(sub.authors) && sub.authors.length > 0 ? sub.authors : [sub.studentName];
  const unique: string[] = [];
  for (const name of raw) {
    const trimmed = String(name || '').trim();
    if (trimmed && !unique.includes(trimmed)) {
      unique.push(trimmed);
    }
    if (unique.length >= 2) break;
  }
  return unique;
}

export function doesSubmissionIncludeStudent(
  sub: LabSubmission,
  group: string,
  studentName: string
): boolean {
  if (!group || !studentName) return false;
  if (sub.group.trim() !== group.trim()) return false;
  return getSubmissionAuthors(sub).includes(studentName.trim());
}

export function makeLabSubmissionId(group: string, studentName: string, workKey: string): string {
  const raw = `${group.trim()}::${studentName.trim()}::${workKey.trim()}`;
  const bytes = new TextEncoder().encode(raw);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `labsub_${hex}`;
}

export async function submitLabWork(params: {
  group: string;
  studentName: string;
  authors?: string[];
  missionId?: string;
  workKey: string;
  workLabel: string;
  submissionUrl: string;
  archiveFileName?: string;
  submittedInMmis?: boolean;
  note?: string;
  aiReview?: LabAiReview | null;
}): Promise<LabSubmission> {
  const now = Date.now();
  const group = params.group.trim();
  const authorsList = getSubmissionAuthors({
    studentName: params.studentName,
    authors: params.authors,
  });
  const primaryAuthor = authorsList[0] || params.studentName.trim();
  const id = makeLabSubmissionId(group, primaryAuthor, params.workKey);
  const record: LabSubmission = {
    id,
    group,
    studentName: primaryAuthor,
    authors: authorsList,
    missionId: params.missionId?.trim() || undefined,
    workKey: params.workKey.trim(),
    workLabel: params.workLabel.trim(),
    submissionUrl: params.submissionUrl.trim(),
    archiveFileName: params.archiveFileName?.trim() || undefined,
    submittedInMmis: Boolean(params.submittedInMmis),
    note: (params.note || '').trim(),
    status: 'pending',
    assignedGrade: null,
    teacherComment: '',
    aiReview: params.aiReview ? stripUndefinedDeep(params.aiReview) : null,
    submittedAtMs: now,
    reviewedAtMs: null,
  };

  const local = readLocalArray<LabSubmission>(LOCAL_LAB_SUBMISSIONS_KEY).filter((x) => x.id !== id);
  const nextLocal = [record, ...local].sort((a, b) => b.submittedAtMs - a.submittedAtMs);
  writeLocalArray(LOCAL_LAB_SUBMISSIONS_KEY, nextLocal);
  getCourseChannel()?.postMessage({ kind: 'lab_submissions_update', items: nextLocal });

  try {
    const payload = stripUndefinedDeep({ ...record }) as Record<string, unknown>;
    await setDoc(doc(db, 'godot_lab_submissions', id), payload);
  } catch (err) {
    console.warn('Firestore lab submission failed, saved locally:', err);
  }

  return record;
}

export async function saveLabAiReview(
  id: string,
  aiReview: LabAiReview
): Promise<void> {
  const cleanReview = stripUndefinedDeep(aiReview);
  const local = readLocalArray<LabSubmission>(LOCAL_LAB_SUBMISSIONS_KEY);
  const nextLocal = local.map((item) =>
    item.id === id ? { ...item, aiReview: cleanReview } : item
  );
  writeLocalArray(LOCAL_LAB_SUBMISSIONS_KEY, nextLocal);
  getCourseChannel()?.postMessage({ kind: 'lab_submissions_update', items: nextLocal });

  try {
    await setDoc(
      doc(db, 'godot_lab_submissions', id),
      { aiReview: cleanReview },
      { merge: true }
    );
  } catch (err) {
    console.warn('Firestore aiReview save failed, saved locally:', err);
  }
}

export function subscribeLabSubmissions(
  onUpdate: (items: LabSubmission[]) => void,
  onError?: (err: unknown) => void
): () => void {
  onUpdate(readLocalArray<LabSubmission>(LOCAL_LAB_SUBMISSIONS_KEY));

  const q = query(
    collection(db, 'godot_lab_submissions'),
    orderBy('submittedAtMs', 'desc'),
    limit(250)
  );
  const unsubFirestore = onSnapshot(
    q,
    (snap) => {
      const remote = snap.docs.map((d) => d.data() as LabSubmission);
      const map = new Map<string, LabSubmission>();
      for (const l of readLocalArray<LabSubmission>(LOCAL_LAB_SUBMISSIONS_KEY)) map.set(l.id, l);
      for (const r of remote) {
        const prev = map.get(r.id);
        const rTime = Math.max(r.reviewedAtMs || 0, r.submittedAtMs || 0);
        const pTime = prev ? Math.max(prev.reviewedAtMs || 0, prev.submittedAtMs || 0) : 0;
        if (!prev || rTime >= pTime) map.set(r.id, r);
      }
      const merged = Array.from(map.values()).sort((a, b) => b.submittedAtMs - a.submittedAtMs);
      writeLocalArray(LOCAL_LAB_SUBMISSIONS_KEY, merged);
      onUpdate(merged);
    },
    (err) => {
      onError?.(err);
      onUpdate(readLocalArray<LabSubmission>(LOCAL_LAB_SUBMISSIONS_KEY));
    }
  );

  const ch = getCourseChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'lab_submissions_update' && Array.isArray(ev.data.items)) {
      onUpdate(ev.data.items);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_LAB_SUBMISSIONS_KEY) {
      onUpdate(readLocalArray<LabSubmission>(LOCAL_LAB_SUBMISSIONS_KEY));
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export async function reviewLabSubmission(
  id: string,
  patch: {
    status: 'graded' | 'returned' | 'pending';
    assignedGrade?: GradeValue;
    teacherComment?: string;
  }
): Promise<void> {
  const now = Date.now();
  const local = readLocalArray<LabSubmission>(LOCAL_LAB_SUBMISSIONS_KEY);
  const nextLocal = local.map((item) =>
    item.id === id
      ? {
          ...item,
          status: patch.status,
          assignedGrade: patch.assignedGrade ?? null,
          teacherComment: patch.teacherComment ?? item.teacherComment ?? '',
          reviewedAtMs: now,
        }
      : item
  );
  writeLocalArray(LOCAL_LAB_SUBMISSIONS_KEY, nextLocal);
  getCourseChannel()?.postMessage({ kind: 'lab_submissions_update', items: nextLocal });

  try {
    await setDoc(
      doc(db, 'godot_lab_submissions', id),
      {
        status: patch.status,
        assignedGrade: patch.assignedGrade ?? null,
        teacherComment: patch.teacherComment ?? '',
        reviewedAtMs: now,
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Firestore lab review failed, saved locally:', err);
  }
}

export async function returnLabWorkByTeacher(params: {
  group: string;
  studentName: string;
  workKey: string;
  workLabel: string;
  missionId?: string;
  teacherComment: string;
  existingSubmission?: LabSubmission | null;
}): Promise<LabSubmission> {
  const now = Date.now();
  const comment = params.teacherComment.trim() || 'Требуется доработка';

  if (params.existingSubmission) {
    await reviewLabSubmission(params.existingSubmission.id, {
      status: 'returned',
      assignedGrade: null,
      teacherComment: comment,
    });
    return {
      ...params.existingSubmission,
      status: 'returned',
      assignedGrade: null,
      teacherComment: comment,
      reviewedAtMs: now,
    };
  }

  const group = params.group.trim();
  const studentName = params.studentName.trim();
  const id = makeLabSubmissionId(group, studentName, params.workKey);
  const record: LabSubmission = {
    id,
    group,
    studentName,
    authors: [studentName],
    missionId: params.missionId?.trim() || undefined,
    workKey: params.workKey.trim(),
    workLabel: params.workLabel.trim(),
    submissionUrl: '',
    submittedInMmis: false,
    note: '',
    status: 'returned',
    assignedGrade: null,
    teacherComment: comment,
    submittedAtMs: now,
    reviewedAtMs: now,
  };

  const local = readLocalArray<LabSubmission>(LOCAL_LAB_SUBMISSIONS_KEY).filter((x) => x.id !== id);
  const nextLocal = [record, ...local].sort((a, b) => b.submittedAtMs - a.submittedAtMs);
  writeLocalArray(LOCAL_LAB_SUBMISSIONS_KEY, nextLocal);
  getCourseChannel()?.postMessage({ kind: 'lab_submissions_update', items: nextLocal });

  try {
    const payload: Record<string, unknown> = { ...record };
    if (!payload.missionId) delete payload.missionId;
    await setDoc(doc(db, 'godot_lab_submissions', id), payload);
  } catch (err) {
    console.warn('Firestore teacher lab return failed, saved locally:', err);
  }

  return record;
}

export async function deleteLabSubmission(id: string): Promise<void> {
  const local = readLocalArray<LabSubmission>(LOCAL_LAB_SUBMISSIONS_KEY).filter((x) => x.id !== id);
  writeLocalArray(LOCAL_LAB_SUBMISSIONS_KEY, local);
  getCourseChannel()?.postMessage({ kind: 'lab_submissions_update', items: local });
  try {
    await deleteDoc(doc(db, 'godot_lab_submissions', id));
  } catch {
    // ignore
  }
}

export function readLocalBonusConfig(): BonusConfig {
  try {
    const raw = localStorage.getItem(LOCAL_BONUS_CONFIG_KEY);
    if (!raw) return DEFAULT_BONUS_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_BONUS_CONFIG,
      ...parsed,
      projectRequirements: Array.isArray(parsed?.projectRequirements)
        ? parsed.projectRequirements
        : DEFAULT_BONUS_CONFIG.projectRequirements,
    };
  } catch {
    return DEFAULT_BONUS_CONFIG;
  }
}

function writeLocalBonusConfig(cfg: BonusConfig) {
  try {
    localStorage.setItem(LOCAL_BONUS_CONFIG_KEY, JSON.stringify(cfg));
    getCourseChannel()?.postMessage({ kind: 'bonus_config_update', config: cfg });
  } catch {
    // ignore
  }
}

export async function saveBonusConfig(cfg: BonusConfig): Promise<void> {
  writeLocalBonusConfig(cfg);
  await setDoc(doc(db, 'godot_test_config', 'bonus_config'), {
    configJson: JSON.stringify(cfg),
    updatedAtMs: Date.now(),
  });
}

export function subscribeBonusConfig(
  onUpdate: (cfg: BonusConfig) => void
): () => void {
  onUpdate(readLocalBonusConfig());

  const unsubFirestore = onSnapshot(
    doc(db, 'godot_test_config', 'bonus_config'),
    (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (typeof data?.configJson === 'string') {
          try {
            const parsed = JSON.parse(data.configJson);
            const merged: BonusConfig = {
              ...DEFAULT_BONUS_CONFIG,
              ...parsed,
              projectRequirements: Array.isArray(parsed?.projectRequirements)
                ? parsed.projectRequirements
                : DEFAULT_BONUS_CONFIG.projectRequirements,
            };
            writeLocalBonusConfig(merged);
            onUpdate(merged);
          } catch {
            // ignore
          }
        }
      }
    },
    () => {
      // keep local
    }
  );

  const ch = getCourseChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'bonus_config_update' && ev.data.config) {
      onUpdate(ev.data.config);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_BONUS_CONFIG_KEY) {
      onUpdate(readLocalBonusConfig());
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export interface AuthoritativeServerTime {
  serverNowMs: number;
  dateKey: string;
  clockTampered: boolean;
  source: 'firestore' | 'http_header';
}

export interface WheelLimitState {
  uid: string;
  dateKey: string;
  count: number;
  maxDateKey: string;
  updatedAtMs: number;
}

const LOCAL_WHEEL_LIMIT_PREFIX = 'mobile_godot_wheel_limit_v2_';

export function formatServerDateKey(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Moscow',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ms));
  } catch {
    const d = new Date(ms + 3 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  }
}

export function getTodayDateKey(): string {
  return formatServerDateKey(Date.now());
}

export async function fetchAuthoritativeServerTime(
  uid?: string | null
): Promise<AuthoritativeServerTime> {
  let serverNowMs: number | null = null;
  let source: 'firestore' | 'http_header' = 'http_header';

  // 1. Try Google Cloud Firestore serverTimestamp() probe (impossible to spoof via OS clock)
  if (uid) {
    try {
      const probeRef = doc(db, 'godot_wheel_time_probe', uid);
      await setDoc(probeRef, { ping: serverTimestamp(), uid });
      const snap = await getDoc(probeRef);
      const ts = snap.data()?.ping as Timestamp | undefined;
      if (ts && typeof ts.toMillis === 'function') {
        serverNowMs = ts.toMillis();
        source = 'firestore';
      }
    } catch {
      // fallback to HTTP Date header
    }
  }

  // 2. Fallback / verify via same-origin cloud server HTTP Date header
  if (serverNowMs === null && typeof window !== 'undefined') {
    try {
      const res = await fetch(`${window.location.origin}/?__ts=${Date.now()}`, {
        method: 'HEAD',
        cache: 'no-store',
      });
      const dateHeader = res.headers.get('date');
      if (dateHeader) {
        const parsed = Date.parse(dateHeader);
        if (!Number.isNaN(parsed)) {
          serverNowMs = parsed;
          source = 'http_header';
        }
      }
    } catch {
      // network error
    }
  }

  if (serverNowMs === null) {
    throw new Error(
      'Не удалось проверить серверное время. Проверьте подключение к интернету.'
    );
  }

  const clockTampered = Math.abs(serverNowMs - Date.now()) > 10 * 60 * 1000;
  return {
    serverNowMs,
    dateKey: formatServerDateKey(serverNowMs),
    clockTampered,
    source,
  };
}

function readLocalWheelLimit(uid: string): WheelLimitState | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_WHEEL_LIMIT_PREFIX}${uid}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLocalWheelLimit(limitState: WheelLimitState) {
  try {
    localStorage.setItem(
      `${LOCAL_WHEEL_LIMIT_PREFIX}${limitState.uid}`,
      JSON.stringify(limitState)
    );
  } catch {
    // ignore
  }
}

export function subscribeWheelLimit(
  uid: string | null,
  onUpdate: (state: WheelLimitState | null) => void
): () => void {
  if (!uid) {
    onUpdate(null);
    return () => {};
  }

  onUpdate(readLocalWheelLimit(uid));

  const unsub = onSnapshot(
    doc(db, 'godot_wheel_limits', uid),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(readLocalWheelLimit(uid));
        return;
      }
      const data = snap.data() as WheelLimitState;
      writeLocalWheelLimit(data);
      onUpdate(data);
    },
    () => {
      onUpdate(readLocalWheelLimit(uid));
    }
  );

  return unsub;
}

export async function recordWheelSpin(
  entry: Omit<WheelSpinRecord, 'id' | 'dateKey' | 'timestampMs'> & {
    serverDateKey: string;
    serverNowMs: number;
  }
): Promise<WheelSpinRecord & { remoteSaved: boolean; errorCode?: string }> {
  const { serverDateKey, serverNowMs, ...rest } = entry;
  const record: WheelSpinRecord = {
    ...rest,
    id: `spin_${serverNowMs}_${Math.random().toString(36).slice(2, 6)}`,
    dateKey: serverDateKey,
    timestampMs: serverNowMs,
  };

  const local = readLocalArray<WheelSpinRecord>(LOCAL_WHEEL_SPINS_KEY);
  const nextLocal = [record, ...local].slice(0, 300);
  writeLocalArray(LOCAL_WHEEL_SPINS_KEY, nextLocal);
  getCourseChannel()?.postMessage({ kind: 'wheel_spins_update', items: nextLocal });

  // Update persistent monotonic daily counter in Firestore
  const prevLimit = readLocalWheelLimit(entry.uid);
  const currentCount =
    prevLimit && prevLimit.dateKey === serverDateKey ? prevLimit.count : 0;
  const maxDateKey =
    prevLimit && prevLimit.maxDateKey > serverDateKey
      ? prevLimit.maxDateKey
      : serverDateKey;
  const nextLimit: WheelLimitState = {
    uid: entry.uid,
    dateKey: serverDateKey,
    count: currentCount + 1,
    maxDateKey,
    updatedAtMs: serverNowMs,
  };
  writeLocalWheelLimit(nextLimit);

  let remoteSaved = false;
  let errorCode: string | undefined;

  try {
    await setDoc(doc(db, 'godot_wheel_spins', record.id), {
      ...record,
      serverCreatedAt: serverTimestamp(),
    });
    remoteSaved = true;
    const limitSnap = await getDoc(doc(db, 'godot_wheel_limits', entry.uid));
    let remoteCount = 0;
    let remoteMaxDate = serverDateKey;
    if (limitSnap.exists()) {
      const d = limitSnap.data() as WheelLimitState;
      if (d.dateKey === serverDateKey) {
        remoteCount = Math.max(currentCount, Number(d.count) || 0);
      }
      if (d.maxDateKey && d.maxDateKey > remoteMaxDate) {
        remoteMaxDate = d.maxDateKey;
      }
    }
    const authoritativeLimit: WheelLimitState = {
      uid: entry.uid,
      dateKey: serverDateKey,
      count: Math.max(nextLimit.count, remoteCount + 1),
      maxDateKey: remoteMaxDate,
      updatedAtMs: serverNowMs,
    };
    writeLocalWheelLimit(authoritativeLimit);
    await setDoc(doc(db, 'godot_wheel_limits', entry.uid), {
      ...authoritativeLimit,
      serverUpdatedAt: serverTimestamp(),
    });
  } catch (err) {
    errorCode = (err as { code?: string })?.code;
    console.warn('Firestore wheel spin save failed, saved locally:', err);
  }

  return { ...record, remoteSaved, errorCode };
}

export function subscribeWheelSpins(
  onUpdate: (items: WheelSpinRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  onUpdate(readLocalArray<WheelSpinRecord>(LOCAL_WHEEL_SPINS_KEY));

  const q = query(
    collection(db, 'godot_wheel_spins'),
    orderBy('timestampMs', 'desc'),
    limit(200)
  );
  const unsubFirestore = onSnapshot(
    q,
    (snap) => {
      const remote = snap.docs.map((d) => {
        const raw = d.data() as WheelSpinRecord & { serverCreatedAt?: Timestamp };
        if (raw.serverCreatedAt && typeof raw.serverCreatedAt.toMillis === 'function') {
          const srvMs = raw.serverCreatedAt.toMillis();
          return {
            ...raw,
            id: raw.id || d.id,
            timestampMs: srvMs,
            dateKey: formatServerDateKey(srvMs),
          };
        }
        return {
          ...raw,
          id: raw.id || d.id,
        } as WheelSpinRecord;
      });
      const map = new Map<string, WheelSpinRecord>();
      for (const l of readLocalArray<WheelSpinRecord>(LOCAL_WHEEL_SPINS_KEY)) map.set(l.id, l);
      for (const r of remote) map.set(r.id, r);
      const merged = Array.from(map.values()).sort((a, b) => b.timestampMs - a.timestampMs);
      writeLocalArray(LOCAL_WHEEL_SPINS_KEY, merged.slice(0, 300));
      onUpdate(merged);
    },
    (err) => {
      onError?.(err);
      onUpdate(readLocalArray<WheelSpinRecord>(LOCAL_WHEEL_SPINS_KEY));
    }
  );

  const ch = getCourseChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'wheel_spins_update' && Array.isArray(ev.data.items)) {
      onUpdate(ev.data.items);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_WHEEL_SPINS_KEY) {
      onUpdate(readLocalArray<WheelSpinRecord>(LOCAL_WHEEL_SPINS_KEY));
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export async function deleteWheelSpin(id: string): Promise<void> {
  const local = readLocalArray<WheelSpinRecord>(LOCAL_WHEEL_SPINS_KEY).filter((x) => x.id !== id);
  writeLocalArray(LOCAL_WHEEL_SPINS_KEY, local);
  getCourseChannel()?.postMessage({ kind: 'wheel_spins_update', items: local });
  try {
    await deleteDoc(doc(db, 'godot_wheel_spins', id));
  } catch {
    // ignore
  }
}

export async function submitMissionReport(params: {
  user: User | null;
  fallbackName?: string;
  topicId: string;
  repository: string;
}): Promise<{ ok: boolean; error?: string }> {
  const repo = params.repository.trim();
  if (!repo) {
    return { ok: false, error: 'Укажите ссылку на репозиторий GitHub.' };
  }
  if (!/^https?:\/\/.+/i.test(repo)) {
    return { ok: false, error: 'Ссылка должна начинаться с http:// или https://.' };
  }

  const uid = params.user?.uid || 'preview_student';
  const studentName = params.user?.displayName || params.fallbackName || 'Студент';

  // Check local duplicate first
  const localSubs = readLocalArray<MissionSubmission>(LOCAL_SUBMISSIONS_KEY);
  if (localSubs.some((s) => s.githubUid === uid && s.topicId === params.topicId)) {
    return { ok: false, error: 'Вы уже отправили отчёт по этой миссии.' };
  }

  if (params.user) {
    try {
      const q = query(
        collection(db, 'submissions-godot'),
        where('githubUid', '==', uid),
        where('topicId', '==', params.topicId)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        return { ok: false, error: 'Вы уже отправили отчёт по этой миссии.' };
      }

      const docRef = await addDoc(collection(db, 'submissions-godot'), {
        studentName,
        githubUid: uid,
        repository: repo,
        topicId: params.topicId,
        timestamp: serverTimestamp(),
      });

      writeLocalArray(LOCAL_SUBMISSIONS_KEY, [
        {
          id: docRef.id,
          studentName,
          githubUid: uid,
          repository: repo,
          topicId: params.topicId,
          timestampMs: Date.now(),
        },
        ...localSubs,
      ]);
      return { ok: true };
    } catch (err) {
      console.warn('Firestore submission failed, saving locally:', err);
    }
  }

  // Fallback local mirror
  writeLocalArray(LOCAL_SUBMISSIONS_KEY, [
    {
      id: `sub_${Date.now()}`,
      studentName,
      githubUid: uid,
      repository: repo,
      topicId: params.topicId,
      timestampMs: Date.now(),
    },
    ...localSubs,
  ]);
  return { ok: true };
}

export function subscribeUserSubmissions(
  uid: string | null,
  onUpdate: (items: MissionSubmission[]) => void
): () => void {
  const effectiveUid = uid || 'preview_student';
  const emitLocal = () => {
    const local = readLocalArray<MissionSubmission>(LOCAL_SUBMISSIONS_KEY).filter(
      (s) => s.githubUid === effectiveUid
    );
    onUpdate(local);
  };
  emitLocal();

  if (!uid) return () => {};

  const q = query(collection(db, 'submissions-godot'), where('githubUid', '==', uid));
  const unsub = onSnapshot(
    q,
    (snap) => {
      const remote: MissionSubmission[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          studentName: data.studentName || 'Студент',
          githubUid: data.githubUid || uid,
          repository: data.repository || '',
          topicId: data.topicId || '',
          timestampMs: extractMillis(data.timestamp),
        };
      });
      onUpdate(remote.sort((a, b) => b.timestampMs - a.timestampMs));
    },
    () => {
      emitLocal();
    }
  );

  return unsub;
}

export function subscribeAllSubmissions(
  onUpdate: (items: MissionSubmission[]) => void
): () => void {
  onUpdate(readLocalArray<MissionSubmission>(LOCAL_SUBMISSIONS_KEY));

  const q = query(
    collection(db, 'submissions-godot'),
    orderBy('timestamp', 'desc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const remote: MissionSubmission[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          studentName: data.studentName || 'Студент',
          githubUid: data.githubUid || '',
          repository: data.repository || '',
          topicId: data.topicId || '',
          timestampMs: extractMillis(data.timestamp),
        };
      });
      onUpdate(remote);
    },
    () => {
      // keep local
    }
  );
}

export async function submitFeedback(params: {
  user?: User | null;
  studentUid?: string | null;
  studentGroup?: string | null;
  fallbackName?: string;
  feedback: string;
}): Promise<{ ok: boolean; error?: string; warning?: string }> {
  const text = params.feedback.trim();
  if (!text) {
    return { ok: false, error: 'Введите текст предложения или отзыва.' };
  }

  const uid = params.studentUid || params.user?.uid || 'student';
  const studentName = params.fallbackName || params.user?.displayName || 'Студент';
  const group = params.studentGroup?.trim() || undefined;
  const now = Date.now();
  const id = `fb_${now}_${Math.random().toString(36).slice(2, 6)}`;

  const entry: FeedbackEntry = {
    id,
    studentName,
    githubUid: uid,
    ...(group ? { group } : {}),
    feedback: text,
    timestampMs: now,
  };

  const localFeed = readLocalArray<FeedbackEntry>(LOCAL_FEEDBACK_KEY);
  const nextLocal = [entry, ...localFeed].slice(0, 150);
  writeLocalArray(LOCAL_FEEDBACK_KEY, nextLocal);
  getCourseChannel()?.postMessage({ kind: 'feedback_update', items: nextLocal });

  try {
    await setDoc(doc(db, 'feedback-godot', id), {
      ...entry,
      timestamp: serverTimestamp(),
    });
    return { ok: true };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    console.warn('Firestore feedback save failed, saved locally:', err);
    if (code === 'permission-denied') {
      return {
        ok: false,
        error:
          'Сервер Firestore отклонил сохранение (нет прав записи для feedback-godot). Сообщите преподавателю.',
      };
    }
    return {
      ok: true,
      warning: 'Сохранено в браузере (нет связи с сервером Firestore).',
    };
  }
}

export function subscribeAllFeedback(
  onUpdate: (items: FeedbackEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  onUpdate(readLocalArray<FeedbackEntry>(LOCAL_FEEDBACK_KEY));

  const q = query(
    collection(db, 'feedback-godot'),
    orderBy('timestamp', 'desc'),
    limit(100)
  );
  const unsubFirestore = onSnapshot(
    q,
    (snap) => {
      const remote: FeedbackEntry[] = snap.docs.map((d) => {
        const data = d.data();
        const tsMs = extractMillis(data.timestamp) || Number(data.timestampMs) || Date.now();
        return {
          id: data.id || d.id,
          studentName: data.studentName || 'Студент',
          githubUid: data.githubUid || '',
          ...(data.group ? { group: String(data.group) } : {}),
          feedback: data.feedback || '',
          timestampMs: tsMs,
        };
      });
      const map = new Map<string, FeedbackEntry>();
      for (const l of readLocalArray<FeedbackEntry>(LOCAL_FEEDBACK_KEY)) map.set(l.id, l);
      for (const r of remote) map.set(r.id, r);
      const merged = Array.from(map.values()).sort((a, b) => b.timestampMs - a.timestampMs);
      writeLocalArray(LOCAL_FEEDBACK_KEY, merged.slice(0, 150));
      onUpdate(merged);
    },
    (err) => {
      onError?.(err);
      onUpdate(readLocalArray<FeedbackEntry>(LOCAL_FEEDBACK_KEY));
    }
  );

  const ch = getCourseChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'feedback_update' && Array.isArray(ev.data.items)) {
      onUpdate(ev.data.items);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_FEEDBACK_KEY) {
      onUpdate(readLocalArray<FeedbackEntry>(LOCAL_FEEDBACK_KEY));
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export async function deleteFeedback(id: string): Promise<void> {
  const local = readLocalArray<FeedbackEntry>(LOCAL_FEEDBACK_KEY).filter((x) => x.id !== id);
  writeLocalArray(LOCAL_FEEDBACK_KEY, local);
  getCourseChannel()?.postMessage({ kind: 'feedback_update', items: local });
  try {
    await deleteDoc(doc(db, 'feedback-godot', id));
  } catch {
    // ignore
  }
}

export function subscribeGlobalTimer(
  onUpdate: (timer: GlobalTimerState | null) => void
): () => void {
  return onSnapshot(
    doc(db, 'system', 'timer'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      const data = snap.data();
      onUpdate({
        startTime: Number(data.startTime) || Date.now(),
        duration: Number(data.duration) || 0,
        goals: Array.isArray(data.goals) ? data.goals : [],
        isActive: Boolean(data.isActive),
      });
    },
    () => {
      onUpdate(null);
    }
  );
}

export async function triggerGlobalTimer(minutes: number, goals: string[]): Promise<void> {
  await setDoc(doc(db, 'system', 'timer'), {
    startTime: Date.now(),
    duration: Math.max(1, minutes) * 60,
    goals,
    isActive: true,
  });
}

export async function stopGlobalTimer(): Promise<void> {
  await setDoc(doc(db, 'system', 'timer'), { isActive: false }, { merge: true });
}

