import React, { useMemo, useState } from 'react';
import { HelpCircle, KeyRound, LogIn, ShieldCheck } from 'lucide-react';
import { GroupRoster } from '../data/defaultRoster';
import {
  loginOrRegisterStudent,
  makeStudentAccountId,
  PasswordResetRequest,
  requestStudentPasswordReset,
  StudentAccount,
  StudentSessionUser,
} from '../services/studentAuthService';

interface StudentLoginPanelProps {
  roster: GroupRoster[];
  accounts: Record<string, StudentAccount>;
  resetRequests?: PasswordResetRequest[];
  authLoading: boolean;
  teacherError?: string | null;
  onStudentLoginSuccess: (session: StudentSessionUser) => void;
  onTeacherSignIn: () => void;
}

export const StudentLoginPanel: React.FC<StudentLoginPanelProps> = ({
  roster,
  accounts,
  resetRequests = [],
  authLoading,
  teacherError = null,
  onStudentLoginSuccess,
  onTeacherSignIn,
}) => {
  const [selectedGroup, setSelectedGroup] = useState<string>(roster[0]?.name || '');
  const [selectedStudent, setSelectedStudent] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [requestingReset, setRequestingReset] = useState<boolean>(false);
  const [localResetSentId, setLocalResetSentId] = useState<string | null>(null);

  const studentsInGroup = useMemo(() => {
    return roster.find((g) => g.name === selectedGroup)?.students || [];
  }, [roster, selectedGroup]);

  const selectedAccountId = useMemo(() => {
    if (!selectedGroup || !selectedStudent) return null;
    return makeStudentAccountId(selectedGroup, selectedStudent);
  }, [selectedGroup, selectedStudent]);

  const selectedAccount = useMemo(() => {
    if (!selectedAccountId) return null;
    return accounts[selectedAccountId] || null;
  }, [accounts, selectedAccountId]);

  const isExistingAccount = Boolean(selectedAccount);

  const hasPendingReset = useMemo(() => {
    if (!selectedAccountId || !isExistingAccount) return false;
    return (
      localResetSentId === selectedAccountId ||
      resetRequests.some((r) => r.accountId === selectedAccountId || r.id === selectedAccountId)
    );
  }, [selectedAccountId, isExistingAccount, localResetSentId, resetRequests]);

  const handleRequestReset = async () => {
    if (!selectedGroup || !selectedStudent || !selectedAccountId || requestingReset) return;
    setRequestingReset(true);
    setError(null);
    try {
      await requestStudentPasswordReset({
        group: selectedGroup,
        studentName: selectedStudent,
      });
      setLocalResetSentId(selectedAccountId);
    } finally {
      setRequestingReset(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await loginOrRegisterStudent({
        group: selectedGroup,
        studentName: selectedStudent,
        password,
        confirmPassword: isExistingAccount ? undefined : confirmPassword,
        cachedAccounts: accounts,
      });
      if (!res.ok || !res.session) {
        setError(res.error || 'Не удалось выполнить вход.');
        return;
      }
      setPassword('');
      setConfirmPassword('');
      setLocalResetSentId(null);
      onStudentLoginSuccess(res.session);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#2A3744] bg-[#161E27] p-6 sm:p-8 space-y-5 shadow-xl">
      <div className="flex items-center justify-between gap-3">
        <div className="w-11 h-11 rounded-lg bg-[#213124] border border-[#5D8247] flex items-center justify-center font-mono text-xl font-bold text-[#CBEF9C]">
          G
        </div>
        <button
          type="button"
          disabled={authLoading}
          onClick={onTeacherSignIn}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#344656] bg-[#11171D] text-[11px] font-medium text-[#9FB0C0] hover:text-white hover:border-[#9ED164] transition-colors cursor-pointer disabled:opacity-50"
        >
          <ShieldCheck className="w-3.5 h-3.5 text-[#9ED164]" />
          <span>{authLoading ? 'Вход...' : 'Вход для преподавателя'}</span>
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="text-xs font-mono text-[#9ED164]">Авторизация</div>
        <h1 className="text-2xl font-bold text-white">Mobile Godot</h1>
        <p className="text-xs text-[#9FB0C0] leading-relaxed">
          Выберите вашу группу, ФИО и введите пароль. При первом входе придуманный пароль закрепится за вашим именем.
        </p>
      </div>

      {teacherError && (
        <div className="p-3 rounded-lg border border-[#E5A454]/50 bg-[#251E15] text-xs text-[#F3D3A7]">
          {teacherError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-mono text-[#8EA0B0] mb-1.5">
            Учебная группа
          </label>
          <select
            value={selectedGroup}
            onChange={(e) => {
              setSelectedGroup(e.target.value);
              setSelectedStudent('');
              setPassword('');
              setConfirmPassword('');
              setError(null);
            }}
            className="w-full bg-[#0F141A] border border-[#344656] rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#9ED164]"
          >
            <option value="">— Выберите группу —</option>
            {roster.map((g) => (
              <option key={g.id} value={g.name}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-mono text-[#8EA0B0] mb-1.5">
            Ваше ФИО
          </label>
          <select
            value={selectedStudent}
            disabled={!selectedGroup}
            onChange={(e) => {
              setSelectedStudent(e.target.value);
              setPassword('');
              setConfirmPassword('');
              setError(null);
            }}
            className="w-full bg-[#0F141A] border border-[#344656] rounded-lg px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#9ED164] disabled:opacity-45"
          >
            <option value="">— Выберите ФИО из списка —</option>
            {studentsInGroup.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-mono text-[#8EA0B0] mb-1.5">
            {isExistingAccount ? 'Пароль' : 'Придумайте пароль'}
          </label>
          <div className="relative">
            <KeyRound className="w-4 h-4 text-[#6C7E8E] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              value={password}
              disabled={!selectedStudent}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                isExistingAccount ? 'Введите ваш пароль' : 'Минимум 4 символа'
              }
              className="w-full bg-[#0F141A] border border-[#344656] rounded-lg pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164] disabled:opacity-45"
            />
          </div>
        </div>

        {selectedStudent && !isExistingAccount && (
          <div>
            <label className="block text-xs font-mono text-[#8EA0B0] mb-1.5">
              Повторите пароль
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Повторите пароль"
              className="w-full bg-[#0F141A] border border-[#344656] rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
            />
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg border border-[#E06C75]/50 bg-[#2D181B] text-xs text-[#FFB8BE]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !selectedGroup || !selectedStudent || !password}
          className="w-full py-3.5 px-4 rounded-lg bg-[#9ED164] text-[#111912] text-sm font-bold hover:bg-[#B4E07F] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <LogIn className="w-4 h-4" />
          <span>
            {submitting
              ? 'Проверка...'
              : isExistingAccount
                ? 'Войти в аккаунт'
                : 'Создать пароль и войти'}
          </span>
        </button>

        {selectedGroup && selectedStudent && isExistingAccount && (
          <div className="pt-2 border-t border-[#24303C]">
            {hasPendingReset ? (
              <div className="p-3 rounded-lg border border-[#E5A454]/45 bg-[#211B13] text-xs text-[#F3D3A7] leading-relaxed">
                Запрос на сброс пароля отправлен преподавателю. Как только он подтвердит сброс, обновите выбор или введите новый пароль здесь.
              </div>
            ) : (
              <button
                type="button"
                disabled={requestingReset}
                onClick={() => void handleRequestReset()}
                className="w-full py-2 px-3 rounded-lg border border-[#344656] bg-[#11171D] text-xs text-[#9FB0C0] hover:text-white hover:border-[#E5A454] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <HelpCircle className="w-3.5 h-3.5 text-[#E5A454]" />
                <span>
                  {requestingReset
                    ? 'Отправка запроса...'
                    : 'Забыли пароль? Запросить сброс у преподавателя'}
                </span>
              </button>
            )}
          </div>
        )}
      </form>
    </div>
  );
};
