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
import type { GroupRoster } from '../data/defaultRoster';
import {
  GradebookConfig,
  makeGradebookKey,
  normalizeStudentRecord,
} from './telemetryService';

export interface AttendanceSession {
  id: string;
  group: string;
  title: string;
  durationMinutes: number;
  startedAtMs: number;
  endsAtMs: number;
  status: 'active' | 'closed';
  requireCode: boolean;
  checkCodeHash: string;
  restrictToCollegeIp: boolean;
  teacherIpPrefixHash: string;
  teacherIpExactHash: string;
  createdAtMs: number;
}

export interface AttendanceSecret {
  sessionId: string;
  checkCode: string;
  teacherIp: string;
  updatedAtMs: number;
}

export type AttendanceStatus = 'present' | 'late' | 'absent';
export type ComputedCellStatus = AttendanceStatus | 'waiting';

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  group: string;
  primaryStudent: string;
  partnerStudent?: string | null;
  students: string[];
  status: AttendanceStatus;
  source: 'student_pc' | 'teacher';
  checkedAtMs: number;
  deviceType: 'desktop' | 'teacher';
  codeVerified: boolean;
  ipMatched: boolean;
}

export interface StudentAttendanceCell {
  status: ComputedCellStatus;
  partnerName?: string | null;
  source?: 'student_pc' | 'teacher' | 'auto';
  checkedAtMs?: number;
  ipMatched?: boolean;
}

export interface StudentAttendanceSummary {
  studentName: string;
  presentCount: number;
  absentCount: number;
  finishedCount: number;
  percentage: number | null;
  cells: Record<string, StudentAttendanceCell>;
}

const LOCAL_ATTENDANCE_SESSIONS_KEY = 'mobile_godot_att_sessions_v1';
const LOCAL_ATTENDANCE_RECORDS_KEY = 'mobile_godot_att_records_v1';
const LOCAL_ATTENDANCE_SECRETS_KEY = 'mobile_godot_att_secrets_v1';
const LOCAL_PC_CHECKIN_LOCK_PREFIX = 'mobile_godot_pc_att_lock_v1_';
const ATT_CHANNEL_NAME = 'mobile_godot_attendance_sync_v1';

let attChannel: BroadcastChannel | null = null;
function getAttChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return null;
  if (!attChannel) {
    attChannel = new BroadcastChannel(ATT_CHANNEL_NAME);
  }
  return attChannel;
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
    // ignore storage quota errors
  }
}

function encodeNameHex(name: string): string {
  const bytes = new TextEncoder().encode(name.trim());
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function makeStudentCheckInId(sessionId: string, studentName: string): string {
  return `${sessionId}__${encodeNameHex(studentName)}`;
}

export function makeTeacherOverrideId(sessionId: string, studentName: string): string {
  return `${sessionId}__tch__${encodeNameHex(studentName)}`;
}

export async function hashSha256(text: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(text);
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback below
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function generate4DigitCode(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return String(1000 + (arr[0] % 9000));
  }
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function detectDesktopPcEnvironment(): { ok: boolean; reason?: string } {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { ok: true };
  }

  const ua = navigator.userAgent || '';
  const isMobileUa =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(ua);
  const uaDataMobile = (navigator as Navigator & { userAgentData?: { mobile?: boolean } })
    .userAgentData?.mobile;

  if (isMobileUa || uaDataMobile === true) {
    return {
      ok: false,
      reason:
        'Обнаружен телефон или планшет. Отметиться на паре можно только с компьютера в кабинете колледжа.',
    };
  }

  const sw = window.screen?.width || window.innerWidth || 0;
  const sh = window.screen?.height || window.innerHeight || 0;
  if (sw < 960 || sh < 520) {
    return {
      ok: false,
      reason:
        'Экран слишком мал для учебного ПК. Откройте портал на компьютере в аудитории колледжа.',
    };
  }

  if (typeof window.matchMedia === 'function') {
    const hasCoarse = window.matchMedia('(pointer: coarse)').matches;
    const hasFine = window.matchMedia('(pointer: fine)').matches;
    if (hasCoarse && !hasFine) {
      return {
        ok: false,
        reason:
          'Устройство с сенсорным экраном без мыши. Отметка разрешена только с ПК в колледже.',
      };
    }
  }

  return { ok: true };
}

export async function fetchPublicIp(): Promise<string | null> {
  const endpoints = [
    'https://api.ipify.org?format=json',
    'https://api64.ipify.org?format=json',
  ];
  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) continue;
      const data = (await res.json()) as { ip?: string };
      if (data?.ip && typeof data.ip === 'string') {
        return data.ip.trim();
      }
    } catch {
      // try next
    } finally {
      window.clearTimeout(timer);
    }
  }
  return null;
}

export function extractIpPrefix(ip: string): string {
  const trimmed = ip.trim();
  if (trimmed.includes('.')) {
    const parts = trimmed.split('.');
    return parts.slice(0, 3).join('.');
  }
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    return parts.slice(0, 4).join(':');
  }
  return trimmed;
}

export function getPcCheckInLock(sessionId: string): string[] | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_PC_CHECKIN_LOCK_PREFIX}${sessionId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : null;
  } catch {
    return null;
  }
}

function setPcCheckInLock(sessionId: string, students: string[]) {
  try {
    localStorage.setItem(`${LOCAL_PC_CHECKIN_LOCK_PREFIX}${sessionId}`, JSON.stringify(students));
  } catch {
    // ignore
  }
}

export function subscribeAttendanceSessions(
  onUpdate: (sessions: AttendanceSession[]) => void,
  onError?: (err: unknown) => void
): () => void {
  onUpdate(readLocalArray<AttendanceSession>(LOCAL_ATTENDANCE_SESSIONS_KEY));

  const q = query(
    collection(db, 'godot_attendance_sessions'),
    orderBy('startedAtMs', 'desc'),
    limit(150)
  );

  const unsubFirestore = onSnapshot(
    q,
    (snap) => {
      const remote: AttendanceSession[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          group: String(data.group || ''),
          title: String(data.title || 'Пара'),
          durationMinutes: Number(data.durationMinutes) || 90,
          startedAtMs: Number(data.startedAtMs) || 0,
          endsAtMs: Number(data.endsAtMs) || 0,
          status: data.status === 'closed' ? 'closed' : 'active',
          requireCode: Boolean(data.requireCode),
          checkCodeHash: String(data.checkCodeHash || ''),
          restrictToCollegeIp: Boolean(data.restrictToCollegeIp),
          teacherIpPrefixHash: String(data.teacherIpPrefixHash || ''),
          teacherIpExactHash: String(data.teacherIpExactHash || ''),
          createdAtMs: Number(data.createdAtMs) || 0,
        };
      });
      writeLocalArray(LOCAL_ATTENDANCE_SESSIONS_KEY, remote);
      onUpdate(remote);
    },
    (err) => {
      onError?.(err);
    }
  );

  const ch = getAttChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'att_sessions_update' && Array.isArray(ev.data.items)) {
      onUpdate(ev.data.items);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_ATTENDANCE_SESSIONS_KEY) {
      onUpdate(readLocalArray<AttendanceSession>(LOCAL_ATTENDANCE_SESSIONS_KEY));
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export function subscribeAttendanceRecords(
  onUpdate: (records: AttendanceRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  onUpdate(readLocalArray<AttendanceRecord>(LOCAL_ATTENDANCE_RECORDS_KEY));

  const q = query(
    collection(db, 'godot_attendance_records'),
    orderBy('checkedAtMs', 'desc'),
    limit(600)
  );

  const unsubFirestore = onSnapshot(
    q,
    (snap) => {
      const remote: AttendanceRecord[] = snap.docs.map((d) => {
        const data = d.data();
        const students = Array.isArray(data.students)
          ? data.students.map((s) => String(s || '').trim()).filter(Boolean)
          : [String(data.primaryStudent || '').trim()].filter(Boolean);
        return {
          id: String(data.id || d.id),
          sessionId: String(data.sessionId || ''),
          group: String(data.group || ''),
          primaryStudent: String(data.primaryStudent || students[0] || ''),
          partnerStudent: data.partnerStudent ? String(data.partnerStudent) : null,
          students,
          status:
            data.status === 'absent' ? 'absent' : data.status === 'late' ? 'late' : 'present',
          source: data.source === 'teacher' ? 'teacher' : 'student_pc',
          checkedAtMs: Number(data.checkedAtMs) || 0,
          deviceType: data.deviceType === 'teacher' ? 'teacher' : 'desktop',
          codeVerified: Boolean(data.codeVerified),
          ipMatched: Boolean(data.ipMatched),
        };
      });
      writeLocalArray(LOCAL_ATTENDANCE_RECORDS_KEY, remote);
      onUpdate(remote);
    },
    (err) => {
      onError?.(err);
    }
  );

  const ch = getAttChannel();
  const handleChannel = (ev: MessageEvent) => {
    if (ev.data?.kind === 'att_records_update' && Array.isArray(ev.data.items)) {
      onUpdate(ev.data.items);
    }
  };
  ch?.addEventListener('message', handleChannel);

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === LOCAL_ATTENDANCE_RECORDS_KEY) {
      onUpdate(readLocalArray<AttendanceRecord>(LOCAL_ATTENDANCE_RECORDS_KEY));
    }
  };
  window.addEventListener('storage', handleStorage);

  return () => {
    unsubFirestore();
    ch?.removeEventListener('message', handleChannel);
    window.removeEventListener('storage', handleStorage);
  };
}

export function subscribeAttendanceSecrets(
  isAdmin: boolean,
  onUpdate: (secrets: Record<string, AttendanceSecret>) => void
): () => void {
  if (!isAdmin) {
    onUpdate({});
    return () => {};
  }

  try {
    const raw = localStorage.getItem(LOCAL_ATTENDANCE_SECRETS_KEY);
    if (raw) onUpdate(JSON.parse(raw));
  } catch {
    // ignore
  }

  const q = query(collection(db, 'godot_attendance_secrets'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, AttendanceSecret> = {};
      for (const d of snap.docs) {
        const data = d.data();
        const sid = String(data.sessionId || d.id);
        map[sid] = {
          sessionId: sid,
          checkCode: String(data.checkCode || ''),
          teacherIp: String(data.teacherIp || ''),
          updatedAtMs: Number(data.updatedAtMs) || 0,
        };
      }
      try {
        localStorage.setItem(LOCAL_ATTENDANCE_SECRETS_KEY, JSON.stringify(map));
      } catch {
        // ignore
      }
      onUpdate(map);
    },
    () => {
      // ignore
    }
  );
}

export async function startAttendanceSession(params: {
  group: string;
  title?: string;
  durationMinutes: number;
  requireCode: boolean;
  restrictToCollegeIp: boolean;
}): Promise<{
  session: AttendanceSession;
  secret: AttendanceSecret;
  ipWarning?: string;
}> {
  const now = Date.now();
  const durationMinutes = Math.max(5, Math.min(240, Math.round(params.durationMinutes) || 90));
  const id = `att_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const checkCode = generate4DigitCode();

  let teacherIp = '';
  let restrictIp = params.restrictToCollegeIp;
  let ipWarning: string | undefined;

  if (restrictIp) {
    const detected = await fetchPublicIp();
    if (detected) {
      teacherIp = detected;
    } else {
      restrictIp = false;
      ipWarning =
        'Не удалось определить внешний IP кабинета — ограничение по IP отключено, проверка идёт по ПК и коду пары.';
    }
  }

  const checkCodeHash = params.requireCode ? await hashSha256(`${id}:${checkCode}`) : '';
  const teacherIpExactHash =
    restrictIp && teacherIp ? await hashSha256(`${id}:${teacherIp}`) : '';
  const teacherIpPrefixHash =
    restrictIp && teacherIp ? await hashSha256(`${id}:${extractIpPrefix(teacherIp)}`) : '';

  const defaultDateLabel = new Date(now).toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
  });
  const title = params.title?.trim() || `Пара · ${defaultDateLabel}`;

  const session: AttendanceSession = {
    id,
    group: params.group.trim(),
    title,
    durationMinutes,
    startedAtMs: now,
    endsAtMs: now + durationMinutes * 60_000,
    status: 'active',
    requireCode: params.requireCode,
    checkCodeHash,
    restrictToCollegeIp: restrictIp,
    teacherIpPrefixHash,
    teacherIpExactHash,
    createdAtMs: now,
  };

  const secret: AttendanceSecret = {
    sessionId: id,
    checkCode,
    teacherIp,
    updatedAtMs: now,
  };

  const prevLocal = readLocalArray<AttendanceSession>(LOCAL_ATTENDANCE_SESSIONS_KEY);
  const nextLocal = [session, ...prevLocal.filter((s) => s.id !== id)];
  writeLocalArray(LOCAL_ATTENDANCE_SESSIONS_KEY, nextLocal);
  getAttChannel()?.postMessage({ kind: 'att_sessions_update', items: nextLocal });

  await Promise.all([
    setDoc(doc(db, 'godot_attendance_sessions', id), session),
    setDoc(doc(db, 'godot_attendance_secrets', id), secret),
  ]);

  return { session, secret, ipWarning };
}

export async function extendAttendanceSession(
  session: AttendanceSession,
  extraMinutes = 15
): Promise<void> {
  const baseEnd = Math.max(Date.now(), session.endsAtMs);
  const nextEndsAtMs = baseEnd + extraMinutes * 60_000;
  const nextDuration = Math.max(
    session.durationMinutes,
    Math.round((nextEndsAtMs - session.startedAtMs) / 60_000)
  );
  await updateDoc(doc(db, 'godot_attendance_sessions', session.id), {
    status: 'active',
    endsAtMs: nextEndsAtMs,
    durationMinutes: nextDuration,
  });
}

export async function closeAttendanceSession(session: AttendanceSession): Promise<void> {
  const nextEndsAtMs = Math.min(session.endsAtMs, Date.now());
  await updateDoc(doc(db, 'godot_attendance_sessions', session.id), {
    status: 'closed',
    endsAtMs: nextEndsAtMs,
  });
}

export async function deleteAttendanceSession(
  sessionId: string,
  allRecords: AttendanceRecord[]
): Promise<void> {
  const localSessions = readLocalArray<AttendanceSession>(LOCAL_ATTENDANCE_SESSIONS_KEY).filter(
    (s) => s.id !== sessionId
  );
  writeLocalArray(LOCAL_ATTENDANCE_SESSIONS_KEY, localSessions);
  getAttChannel()?.postMessage({ kind: 'att_sessions_update', items: localSessions });

  const related = allRecords.filter((r) => r.sessionId === sessionId);
  await Promise.all([
    deleteDoc(doc(db, 'godot_attendance_sessions', sessionId)).catch(() => {}),
    deleteDoc(doc(db, 'godot_attendance_secrets', sessionId)).catch(() => {}),
    ...related.map((r) => deleteDoc(doc(db, 'godot_attendance_records', r.id)).catch(() => {})),
  ]);
}

export async function setStudentAttendanceOverride(params: {
  sessionId: string;
  group: string;
  studentName: string;
  status: AttendanceStatus;
}): Promise<void> {
  const id = makeTeacherOverrideId(params.sessionId, params.studentName);
  const now = Date.now();
  const record: AttendanceRecord = {
    id,
    sessionId: params.sessionId,
    group: params.group.trim(),
    primaryStudent: params.studentName.trim(),
    partnerStudent: null,
    students: [params.studentName.trim()],
    status: params.status,
    source: 'teacher',
    checkedAtMs: now,
    deviceType: 'teacher',
    codeVerified: true,
    ipMatched: true,
  };

  const prev = readLocalArray<AttendanceRecord>(LOCAL_ATTENDANCE_RECORDS_KEY);
  const next = [record, ...prev.filter((r) => r.id !== id)];
  writeLocalArray(LOCAL_ATTENDANCE_RECORDS_KEY, next);
  getAttChannel()?.postMessage({ kind: 'att_records_update', items: next });

  await setDoc(doc(db, 'godot_attendance_records', id), record);
}

export async function submitStudentAttendanceCheckIn(params: {
  session: AttendanceSession;
  primaryStudent: string;
  partnerStudent?: string | null;
  enteredCode?: string;
}): Promise<{ ok: true; record: AttendanceRecord } | { ok: false; error: string }> {
  const { session, primaryStudent, partnerStudent, enteredCode } = params;
  const now = Date.now();

  if (session.status !== 'active' || now > session.endsAtMs) {
    return { ok: false, error: 'Время отметки для этой пары уже закончилось.' };
  }

  const pcCheck = detectDesktopPcEnvironment();
  if (!pcCheck.ok) {
    return { ok: false, error: pcCheck.reason || 'Отметка доступна только с ПК в колледже.' };
  }

  const primary = primaryStudent.trim();
  const partner = partnerStudent?.trim() || null;

  if (partner && partner === primary) {
    return { ok: false, error: 'Нельзя выбрать самого себя в качестве соседа.' };
  }

  const pcLock = getPcCheckInLock(session.id);
  if (pcLock && !pcLock.includes(primary)) {
    return {
      ok: false,
      error: `С этого компьютера уже отметились на этой паре (${pcLock.join(' + ')}). Если это ошибка, обратитесь к преподавателю.`,
    };
  }

  let codeVerified = !session.requireCode;
  if (session.requireCode) {
    const cleanCode = (enteredCode || '').trim();
    if (!cleanCode) {
      return { ok: false, error: 'Введите 4-значный код пары с экрана преподавателя.' };
    }
    const candidateHash = await hashSha256(`${session.id}:${cleanCode}`);
    if (candidateHash !== session.checkCodeHash) {
      return { ok: false, error: 'Неверный код пары. Сверьте код с экраном преподавателя.' };
    }
    codeVerified = true;
  }

  let ipMatched = !session.restrictToCollegeIp;
  if (session.restrictToCollegeIp) {
    const myIp = await fetchPublicIp();
    if (!myIp) {
      return {
        ok: false,
        error:
          'Не удалось подтвердить сеть колледжа (сервис проверки IP недоступен). Обратитесь к преподавателю для ручной отметки.',
      };
    }
    const [exactHash, prefixHash] = await Promise.all([
      hashSha256(`${session.id}:${myIp}`),
      hashSha256(`${session.id}:${extractIpPrefix(myIp)}`),
    ]);
    ipMatched =
      exactHash === session.teacherIpExactHash || prefixHash === session.teacherIpPrefixHash;
    if (!ipMatched) {
      return {
        ok: false,
        error:
          'Этот компьютер находится не в сети колледжа. Отметиться на паре можно только с ПК в аудитории.',
      };
    }
  }

  const students = partner ? [primary, partner] : [primary];
  const isLate = now - session.startedAtMs > 15 * 60_000;
  const id = makeStudentCheckInId(session.id, primary);

  const record: AttendanceRecord = {
    id,
    sessionId: session.id,
    group: session.group.trim(),
    primaryStudent: primary,
    partnerStudent: partner,
    students,
    status: isLate ? 'late' : 'present',
    source: 'student_pc',
    checkedAtMs: now,
    deviceType: 'desktop',
    codeVerified,
    ipMatched,
  };

  try {
    await setDoc(doc(db, 'godot_attendance_records', id), record);
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'permission-denied') {
      return {
        ok: false,
        error:
          'Запись отклонена сервером (время пары истекло либо вы уже отметились в этой сессии).',
      };
    }
    return { ok: false, error: 'Не удалось сохранить отметку в базе данных. Повторите попытку.' };
  }

  setPcCheckInLock(session.id, students);
  const prev = readLocalArray<AttendanceRecord>(LOCAL_ATTENDANCE_RECORDS_KEY);
  const next = [record, ...prev.filter((r) => r.id !== id)];
  writeLocalArray(LOCAL_ATTENDANCE_RECORDS_KEY, next);
  getAttChannel()?.postMessage({ kind: 'att_records_update', items: next });

  return { ok: true, record };
}

export function isAttendanceSessionFinished(session: AttendanceSession, nowMs: number): boolean {
  return session.status === 'closed' || nowMs >= session.endsAtMs;
}

export function computeGroupAttendanceSummary(params: {
  groupName: string;
  students: string[];
  sessions: AttendanceSession[];
  records: AttendanceRecord[];
  nowMs?: number;
}): {
  groupSessions: AttendanceSession[];
  finishedSessionsCount: number;
  byStudent: Record<string, StudentAttendanceSummary>;
} {
  const now = params.nowMs ?? Date.now();
  const groupSessions = params.sessions
    .filter((s) => s.group.trim() === params.groupName.trim())
    .sort((a, b) => a.startedAtMs - b.startedAtMs);

  const finishedSessionsCount = groupSessions.filter((s) =>
    isAttendanceSessionFinished(s, now)
  ).length;

  const groupRecords = params.records.filter((r) => r.group.trim() === params.groupName.trim());

  const byStudent: Record<string, StudentAttendanceSummary> = {};

  for (const studentName of params.students) {
    const cells: Record<string, StudentAttendanceCell> = {};
    let presentCount = 0;
    let absentCount = 0;

    for (const sess of groupSessions) {
      const sessRecords = groupRecords.filter((r) => r.sessionId === sess.id);
      const teacherOverride = sessRecords.find(
        (r) => r.source === 'teacher' && r.students.includes(studentName)
      );
      const studentCheckIn = sessRecords.find(
        (r) => r.source === 'student_pc' && r.students.includes(studentName)
      );

      let cell: StudentAttendanceCell;
      if (teacherOverride) {
        cell = {
          status: teacherOverride.status,
          source: 'teacher',
          checkedAtMs: teacherOverride.checkedAtMs,
          ipMatched: true,
        };
      } else if (studentCheckIn) {
        const partner =
          studentCheckIn.students.length > 1
            ? studentCheckIn.students.find((n) => n !== studentName) || null
            : null;
        cell = {
          status: studentCheckIn.status,
          partnerName: partner,
          source: 'student_pc',
          checkedAtMs: studentCheckIn.checkedAtMs,
          ipMatched: studentCheckIn.ipMatched,
        };
      } else if (isAttendanceSessionFinished(sess, now)) {
        cell = {
          status: 'absent',
          source: 'auto',
        };
      } else {
        cell = {
          status: 'waiting',
          source: 'auto',
        };
      }

      cells[sess.id] = cell;

      if (isAttendanceSessionFinished(sess, now)) {
        if (cell.status === 'present' || cell.status === 'late') {
          presentCount += 1;
        } else {
          absentCount += 1;
        }
      }
    }

    byStudent[studentName] = {
      studentName,
      presentCount,
      absentCount,
      finishedCount: finishedSessionsCount,
      percentage:
        finishedSessionsCount > 0 ? Math.round((presentCount / finishedSessionsCount) * 100) : null,
      cells,
    };
  }

  return {
    groupSessions,
    finishedSessionsCount,
    byStudent,
  };
}

export function applyLiveAttendanceToGradebook(
  gradebook: GradebookConfig,
  roster: GroupRoster[],
  sessions: AttendanceSession[],
  records: AttendanceRecord[],
  nowMs?: number
): GradebookConfig {
  const now = nowMs ?? Date.now();
  let changed = false;
  const nextRecords = { ...(gradebook.records || {}) };

  for (const grp of roster) {
    const summary = computeGroupAttendanceSummary({
      groupName: grp.name,
      students: grp.students,
      sessions,
      records,
      nowMs: now,
    });
    if (summary.finishedSessionsCount === 0) continue;

    for (const studentName of grp.students) {
      const pct = summary.byStudent[studentName]?.percentage ?? null;
      if (pct === null) continue;
      const key = makeGradebookKey(grp.name, studentName);
      const current = normalizeStudentRecord(nextRecords[key], gradebook.labsCount || 6);
      if (current.attendance !== pct) {
        nextRecords[key] = {
          ...current,
          attendance: pct,
        };
        changed = true;
      }
    }
  }

  if (!changed) return gradebook;
  return {
    ...gradebook,
    records: nextRecords,
  };
}
