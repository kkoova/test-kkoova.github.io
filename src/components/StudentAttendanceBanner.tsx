import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MonitorCheck,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { GroupRoster } from '../data/defaultRoster';
import {
  AttendanceRecord,
  AttendanceSession,
  computeGroupAttendanceSummary,
  detectDesktopPcEnvironment,
  getPcCheckInLock,
  submitStudentAttendanceCheckIn,
} from '../services/attendanceService';

interface StudentAttendanceBannerProps {
  studentName: string;
  groupName: string;
  roster: GroupRoster[];
  sessions: AttendanceSession[];
  records: AttendanceRecord[];
  nowMs: number;
}

function formatLeft(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const StudentAttendanceBanner: React.FC<StudentAttendanceBannerProps> = ({
  studentName,
  groupName,
  roster,
  sessions,
  records,
  nowMs,
}) => {
  const [mode, setMode] = useState<'solo' | 'pair'>('solo');
  const [partnerName, setPartnerName] = useState<string>('');
  const [enteredCode, setEnteredCode] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeSession = useMemo(() => {
    return (
      sessions.find(
        (s) =>
          s.group.trim() === groupName.trim() &&
          s.status === 'active' &&
          nowMs < s.endsAtMs
      ) || null
    );
  }, [sessions, groupName, nowMs]);

  const groupStudents = useMemo(
    () => roster.find((g) => g.name.trim() === groupName.trim())?.students || [],
    [roster, groupName]
  );

  const groupSummary = useMemo(() => {
    if (!activeSession) return null;
    return computeGroupAttendanceSummary({
      groupName,
      students: groupStudents,
      sessions: [activeSession],
      records,
      nowMs,
    });
  }, [activeSession, groupName, groupStudents, records, nowMs]);

  if (!activeSession) return null;

  const myCell = groupSummary?.byStudent[studentName]?.cells[activeSession.id];
  const isMarked =
    myCell?.status === 'present' || myCell?.status === 'late';
  const pcCheck = detectDesktopPcEnvironment();
  const pcLock = getPcCheckInLock(activeSession.id);

  const availableNeighbors = groupStudents.filter((st) => {
    if (st === studentName) return false;
    const cell = groupSummary?.byStudent[st]?.cells[activeSession.id];
    return cell?.status !== 'present' && cell?.status !== 'late';
  });

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (mode === 'pair' && !partnerName) {
      setErrorMsg('Выберите соседа из списка группы или переключитесь на «Я один».');
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitStudentAttendanceCheckIn({
        session: activeSession,
        primaryStudent: studentName,
        partnerStudent: mode === 'pair' ? partnerName : null,
        enteredCode: activeSession.requireCode ? enteredCode : undefined,
      });
      if (!res.ok) {
        setErrorMsg((res as { ok: false; error: string }).error);
      } else {
        setEnteredCode('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const timeLeftMs = Math.max(0, activeSession.endsAtMs - nowMs);

  if (isMarked) {
    return (
      <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4">
        <div className="rounded-xl border border-[#4E7A45] bg-[#162319] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-[#CBEF9C]">
            <CheckCircle2 className="w-4 h-4 text-[#9ED164] shrink-0" />
            <span>
              <strong>Посещаемость отмечена:</strong> {activeSession.title} ({groupName})
              {myCell?.partnerName ? ` · за одним ПК с ${myCell.partnerName}` : ' · индивидуально'}
              {myCell?.status === 'late' ? ' (опоздание)' : ''}
            </span>
          </div>
          <span className="font-mono text-[#9ED164] tabular-nums">
            До закрытия переклички: {formatLeft(timeLeftMs)}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4">
      <div className="rounded-xl border border-[#5D8247] bg-[#152019] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-[#213124] border border-[#5D8247] text-[11px] font-mono text-[#CBEF9C]">
                <UserCheck className="w-3.5 h-3.5" />
                <span>Идёт проверка посещаемости</span>
              </span>
              <span className="font-mono text-xs text-[#9FB0C0]">{groupName}</span>
            </div>
            <h3 className="text-sm sm:text-base font-bold text-white">
              {activeSession.title} — отметьтесь на паре
            </h3>
            <p className="text-xs text-[#9FB0C0]">
              Отметка доступна только с учебного компьютера в колледже. Если не отметиться до конца времени — автоматически проставится «Н».
            </p>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#324D3A] bg-[#101813] font-mono text-xs text-[#CBEF9C] tabular-nums shrink-0">
            <Clock className="w-3.5 h-3.5 text-[#9ED164]" />
            <span>Осталось: {formatLeft(timeLeftMs)}</span>
          </div>
        </div>

        {!pcCheck.ok ? (
          <div className="p-3.5 rounded-lg border border-[#7D3A42] bg-[#2D181B] flex items-start gap-2.5 text-xs text-[#FFB8BE]">
            <AlertTriangle className="w-4 h-4 text-[#E06C75] shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Отметка с этого устройства заблокирована</div>
              <div className="mt-0.5">{pcCheck.reason}</div>
            </div>
          </div>
        ) : pcLock && !pcLock.includes(studentName) ? (
          <div className="p-3.5 rounded-lg border border-[#78572D] bg-[#261E14] flex items-start gap-2.5 text-xs text-[#F3D3A7]">
            <AlertTriangle className="w-4 h-4 text-[#E5A454] shrink-0 mt-0.5" />
            <div>
              С этого ПК уже прошла отметка на текущей паре ({pcLock.join(' + ')}). Для ручной отметки обратитесь к преподавателю.
            </div>
          </div>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setMode('solo');
                  setPartnerName('');
                  setErrorMsg(null);
                }}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer flex items-center gap-2.5 ${
                  mode === 'solo'
                    ? 'border-[#9ED164] bg-[#203023] text-white'
                    : 'border-[#2B3B31] bg-[#101713] text-[#9FB0C0] hover:border-[#4A6453]'
                }`}
              >
                <MonitorCheck className="w-4 h-4 text-[#9ED164] shrink-0" />
                <div>
                  <div className="text-xs font-bold">Я один за этим ПК</div>
                  <div className="text-[11px] opacity-80">Отметить только себя ({studentName})</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('pair');
                  setErrorMsg(null);
                }}
                className={`p-3 rounded-lg border text-left transition-colors cursor-pointer flex items-center gap-2.5 ${
                  mode === 'pair'
                    ? 'border-[#9ED164] bg-[#203023] text-white'
                    : 'border-[#2B3B31] bg-[#101713] text-[#9FB0C0] hover:border-[#4A6453]'
                }`}
              >
                <Users className="w-4 h-4 text-[#7CC4FA] shrink-0" />
                <div>
                  <div className="text-xs font-bold">Вдвоём за одним ПК (+1 сосед)</div>
                  <div className="text-[11px] opacity-80">Отметить себя и 1 соседа за столом</div>
                </div>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              {mode === 'pair' && (
                <div className="md:col-span-5">
                  <label className="block font-mono text-[11px] text-[#9FB0C0] mb-1">
                    Сосед по ПК (максимум 1 из группы {groupName})
                  </label>
                  <select
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    className="w-full bg-[#0F141A] border border-[#344656] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                  >
                    <option value="">Выберите соседа...</option>
                    {availableNeighbors.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeSession.requireCode && (
                <div className={mode === 'pair' ? 'md:col-span-3' : 'md:col-span-4'}>
                  <label className="block font-mono text-[11px] text-[#9FB0C0] mb-1">
                    Код пары с экрана преподавателя
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={enteredCode}
                    onChange={(e) => setEnteredCode(e.target.value.replace(/\s+/g, ''))}
                    placeholder="4 цифры"
                    className="w-full bg-[#0F141A] border border-[#344656] rounded-lg px-3 py-2 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-[#9ED164]"
                  />
                </div>
              )}

              <div
                className={
                  mode === 'pair'
                    ? activeSession.requireCode
                      ? 'md:col-span-4'
                      : 'md:col-span-7'
                    : activeSession.requireCode
                      ? 'md:col-span-8'
                      : 'md:col-span-12'
                }
              >
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#9ED164] text-[#111912] text-xs font-bold hover:bg-[#B4E07F] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Проверка ПК и сохранение...'
                      : mode === 'pair' && partnerName
                        ? `Подтвердить пару (${studentName} + ${partnerName})`
                        : 'Подтвердить присутствие на паре'}
                  </span>
                </button>
              </div>
            </div>

            {activeSession.restrictToCollegeIp && (
              <div className="text-[11px] font-mono text-[#8EA0B0]">
                Включена проверка аудиторной сети (IP колледжа) + контроль учебного ПК.
              </div>
            )}

            {errorMsg && (
              <div className="p-2.5 rounded border border-[#7D3A42] bg-[#2D181B] text-xs text-[#FFB8BE]">
                {errorMsg}
              </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
