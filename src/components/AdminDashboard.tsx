import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  Eye,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Maximize2,
  MessageSquare,
  Monitor,
  Plus,
  Presentation,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { GroupRoster } from '../data/defaultRoster';
import { ALL_DEFAULT_QUESTIONS, Question } from '../data/questions';
import {
  AiCompatPreset,
  AiPrecheckSettings,
  AiProviderType,
  BonusSubmission,
  deleteBonusSubmission,
  deleteFeedback,
  deleteLabSubmission,
  deleteWheelSpin,
  doesSubmissionIncludeStudent,
  FeedbackEntry,
  fetchServerAiKeyStatus,
  getSubmissionAuthors,
  GigaChatScope,
  GlobalTimerState,
  LabAiReview,
  LabSubmission,
  LessonData,
  Mission,
  returnLabWorkByTeacher,
  reviewLabSubmission,
  runLabPrecheck,
  saveAiSettings,
  saveLabAiReview,
  ServerAiKeyStatus,
  stopGlobalTimer,
  triggerGlobalTimer,
  WheelSpinRecord,
} from '../services/courseService';
import {
  dismissPasswordResetRequest,
  makeStudentAccountId,
  PasswordResetRequest,
  resetStudentAccountPassword,
  StudentAccount,
} from '../services/studentAuthService';
import {
  computeStudentSemesterSummary,
  formatGradeValue,
  formatScheduledDateRu,
  getSessionEffectiveGrade5,
  GradebookConfig,
  GradeValue,
  makeGradebookKey,
  normalizeStudentRecord,
  ProjectGuideConfig,
  removeSession,
  saveGradebook,
  saveProjectGuide,
  saveQuestions,
  saveRoster,
  saveTestConfigs,
  StudentGradeRecord,
  StudentSession,
  SyncStatus,
  TestDefinition,
  updateSessionGrade,
  ViolationEvent,
} from '../services/telemetryService';
import { QuestionEditorModal } from './QuestionEditorModal';
import { MissionEditorPanel } from './MissionEditorPanel';
import { LabAiReviewCard } from './LabPrecheckPanel';
import {
  applyLiveAttendanceToGradebook,
  AttendanceRecord,
  AttendanceSecret,
  AttendanceSession,
  AttendanceStatus,
  closeAttendanceSession,
  computeGroupAttendanceSummary,
  deleteAttendanceSession,
  extendAttendanceSession,
  isAttendanceSessionFinished,
  setStudentAttendanceOverride,
  startAttendanceSession,
} from '../services/attendanceService';

const MMIS_TRANSFERRED_STORAGE_KEY = 'godot_mmis_transferred_v1';

const HARDENED_FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAdmin() {
      return request.auth != null && request.auth.uid == "A4x3C68w2tSp65CplZgxEflCeVh1";
    }

    function validStr(val, minLen, maxLen) {
      return val is string && val.size() >= minLen && val.size() <= maxLen;
    }

    // Конфигурация, тесты, вопросы, группы и ВСЕ оценки в ведомости — меняет ТОЛЬКО преподаватель
    match /godot_test_config/{docId} {
      allow read: if true;
      allow write: if isAdmin();
    }

    // Таймер класса — меняет ТОЛЬКО преподаватель
    match /system/{docId} {
      allow read: if true;
      allow write: if isAdmin();
    }

    // Сессии тестирования: после завершения менять оценку или удалять может ТОЛЬКО преподаватель
    match /godot_test_sessions/{docId} {
      allow read: if true;
      allow delete: if isAdmin();
      allow create: if isAdmin() || (
        request.resource.data.status == 'in_progress' &&
        request.resource.data.violationsCount == 0 &&
        request.resource.data.score == null &&
        request.resource.data.percentage == null &&
        request.resource.data.gradeLabel == null &&
        !('manualGrade5' in request.resource.data) &&
        !('gradeEditedByTeacher' in request.resource.data) &&
        validStr(request.resource.data.studentName, 1, 160) &&
        validStr(request.resource.data.group, 1, 80) &&
        request.resource.data.totalQuestions is int &&
        request.resource.data.totalQuestions > 0 &&
        request.resource.data.totalQuestions <= 200
      );
      allow update: if isAdmin() || (
        resource.data.status != 'completed' &&
        request.resource.data.studentName == resource.data.studentName &&
        request.resource.data.group == resource.data.group &&
        request.resource.data.testId == resource.data.testId &&
        request.resource.data.totalQuestions == resource.data.totalQuestions &&
        request.resource.data.violationsCount is int &&
        request.resource.data.violationsCount >= resource.data.violationsCount &&
        !('manualGrade5' in request.resource.data) &&
        !('gradeEditedByTeacher' in request.resource.data) &&
        (
          (
            request.resource.data.status in ['in_progress', 'violation_paused'] &&
            request.resource.data.score == resource.data.score &&
            request.resource.data.percentage == resource.data.percentage &&
            request.resource.data.gradeLabel == resource.data.gradeLabel
          ) ||
          (
            request.resource.data.status == 'completed' &&
            request.resource.data.score is int &&
            request.resource.data.score >= 0 &&
            request.resource.data.score <= resource.data.totalQuestions &&
            request.resource.data.percentage is int &&
            request.resource.data.percentage >= 0 &&
            request.resource.data.percentage <= 100
          )
        )
      );
    }

    match /godot_test_violations/{docId} {
      allow read: if true;
      allow create: if isAdmin() || (
        validStr(request.resource.data.sessionId, 1, 120) &&
        validStr(request.resource.data.studentName, 1, 160) &&
        validStr(request.resource.data.group, 1, 80) &&
        validStr(request.resource.data.label, 1, 300)
      );
      allow update, delete: if isAdmin();
    }

    // Сдача работ: студент может только отправить работу со статусом 'pending' и без оценки
    match /godot_lab_submissions/{docId} {
      allow read: if true;
      allow delete: if isAdmin();
      allow create: if isAdmin() || (
        request.resource.data.status == 'pending' &&
        request.resource.data.assignedGrade == null &&
        request.resource.data.teacherComment == '' &&
        request.resource.data.reviewedAtMs == null &&
        validStr(request.resource.data.studentName, 1, 160) &&
        validStr(request.resource.data.group, 1, 80) &&
        validStr(request.resource.data.workKey, 1, 80) &&
        validStr(request.resource.data.workLabel, 1, 120) &&
        validStr(request.resource.data.submissionUrl, 1, 500)
      );
      allow update: if isAdmin() || (
        resource.data.status != 'graded' &&
        request.resource.data.group == resource.data.group &&
        request.resource.data.studentName == resource.data.studentName &&
        request.resource.data.workKey == resource.data.workKey &&
        request.resource.data.status == 'pending' &&
        request.resource.data.assignedGrade == null &&
        request.resource.data.teacherComment == '' &&
        request.resource.data.reviewedAtMs == null &&
        validStr(request.resource.data.submissionUrl, 1, 500)
      );
    }

    match /godot_bonus_submissions/{docId} {
      allow read: if true;
      allow create: if isAdmin() || (
        validStr(request.resource.data.studentName, 1, 160) &&
        validStr(request.resource.data.group, 1, 80) &&
        request.resource.data.kind in ['quiz', 'project'] &&
        (!('score' in request.resource.data) || (
          request.resource.data.score is int &&
          request.resource.data.score >= 0 &&
          request.resource.data.score <= 5
        ))
      );
      allow update, delete: if isAdmin();
    }

    match /godot_wheel_spins/{docId} {
      allow read: if true;
      allow create: if isAdmin() || (
        validStr(request.resource.data.uid, 1, 160) &&
        validStr(request.resource.data.userName, 1, 200) &&
        validStr(request.resource.data.labName, 1, 80) &&
        request.resource.data.won is bool
      );
      allow update, delete: if isAdmin();
    }

    match /godot_wheel_limits/{docId} {
      allow read: if true;
      allow create: if isAdmin() || (
        request.resource.data.uid == docId &&
        request.resource.data.count is int &&
        request.resource.data.count >= 1 &&
        request.resource.data.count <= 3
      );
      allow update: if isAdmin() || (
        request.resource.data.uid == docId &&
        request.resource.data.count is int &&
        request.resource.data.count >= 1 &&
        request.resource.data.count <= 3 &&
        (
          (
            request.resource.data.dateKey == resource.data.dateKey &&
            request.resource.data.count > resource.data.count &&
            request.resource.data.maxDateKey >= resource.data.maxDateKey
          ) ||
          (
            request.resource.data.dateKey > resource.data.maxDateKey &&
            request.resource.data.count == 1
          )
        )
      );
      allow delete: if isAdmin();
    }

    match /godot_wheel_time_probe/{docId} {
      allow read: if true;
      allow create, update: if isAdmin() || (
        request.resource.data.uid == docId &&
        request.resource.data.ping == request.time
      );
      allow delete: if isAdmin();
    }

    // Аккаунты студентов: чужой или уже занятый пароль перезаписать нельзя
    match /godot_student_accounts/{docId} {
      allow read: if true;
      allow create: if isAdmin() || (
        !exists(/databases/$(database)/documents/godot_student_accounts/$(docId)) &&
        request.resource.data.id == docId &&
        validStr(request.resource.data.group, 1, 80) &&
        validStr(request.resource.data.studentName, 1, 160) &&
        validStr(request.resource.data.passwordHash, 16, 256) &&
        validStr(request.resource.data.salt, 8, 128)
      );
      allow update: if isAdmin() || (
        request.resource.data.id == resource.data.id &&
        request.resource.data.group == resource.data.group &&
        request.resource.data.studentName == resource.data.studentName &&
        request.resource.data.passwordHash == resource.data.passwordHash &&
        request.resource.data.salt == resource.data.salt &&
        request.resource.data.createdAtMs == resource.data.createdAtMs
      );
      allow delete: if isAdmin();
    }

    match /godot_password_reset_requests/{docId} {
      allow read: if true;
      allow create, update: if isAdmin() || (
        request.resource.data.accountId == docId &&
        validStr(request.resource.data.group, 1, 80) &&
        validStr(request.resource.data.studentName, 1, 160)
      );
      allow delete: if isAdmin();
    }

    match /feedback-godot/{docId} {
      allow read: if true;
      allow create: if isAdmin() || (
        validStr(request.resource.data.studentName, 1, 200) &&
        validStr(request.resource.data.feedback, 1, 2000)
      );
      allow update, delete: if isAdmin();
    }

    function isValidAttId(id) {
      return id is string && id.size() >= 4 && id.size() <= 240 && id.matches('^[a-zA-Z0-9_\\\\-]+$');
    }

    function isValidStudentAttendanceRecord(recordId) {
      let data = request.resource.data;
      let sessPath = /databases/$(database)/documents/godot_attendance_sessions/$(data.sessionId);
      return isValidAttId(recordId) &&
        data.keys().hasAll([
          'id', 'sessionId', 'group', 'primaryStudent', 'students',
          'status', 'source', 'checkedAtMs', 'deviceType', 'codeVerified', 'ipMatched'
        ]) &&
        data.keys().hasOnly([
          'id', 'sessionId', 'group', 'primaryStudent', 'partnerStudent', 'students',
          'status', 'source', 'checkedAtMs', 'deviceType', 'codeVerified', 'ipMatched'
        ]) &&
        data.id == recordId &&
        validStr(data.sessionId, 4, 120) &&
        validStr(data.group, 1, 80) &&
        validStr(data.primaryStudent, 1, 160) &&
        (!('partnerStudent' in data) || data.partnerStudent == null || (
          validStr(data.partnerStudent, 1, 160) &&
          data.partnerStudent != data.primaryStudent
        )) &&
        data.students is list &&
        data.students.size() >= 1 &&
        data.students.size() <= 2 &&
        data.students[0] is string &&
        data.students[0] == data.primaryStudent &&
        (
          data.students.size() == 1 ||
          (data.students[1] is string &&
           data.students[1] != data.primaryStudent &&
           validStr(data.students[1], 1, 160))
        ) &&
        data.source == 'student_pc' &&
        data.status in ['present', 'late'] &&
        data.deviceType == 'desktop' &&
        data.codeVerified is bool &&
        data.ipMatched is bool &&
        data.checkedAtMs is int &&
        exists(sessPath) &&
        get(sessPath).data.status == 'active' &&
        get(sessPath).data.group == data.group &&
        request.time.toMillis() <= get(sessPath).data.endsAtMs + 60000 &&
        (!get(sessPath).data.requireCode || data.codeVerified == true) &&
        (!get(sessPath).data.restrictToCollegeIp || data.ipMatched == true);
    }

    match /godot_attendance_sessions/{sessionId} {
      allow read: if true;
      allow create, update, delete: if isAdmin();
    }

    match /godot_attendance_secrets/{sessionId} {
      allow read, write: if isAdmin();
    }

    match /godot_attendance_records/{recordId} {
      allow read: if true;
      allow create: if isAdmin() || isValidStudentAttendanceRecord(recordId);
      allow update, delete: if isAdmin();
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;

interface AdminDashboardProps {
  sessions: StudentSession[];
  violations: ViolationEvent[];
  syncStatus: SyncStatus;
  blockedCollections?: string[];
  roster: GroupRoster[];
  tests: TestDefinition[];
  questions: Question[];
  projectGuide: ProjectGuideConfig;
  gradebook: GradebookConfig;
  allFeedback: FeedbackEntry[];
  bonusSubmissions: BonusSubmission[];
  labSubmissions: LabSubmission[];
  wheelSpins: WheelSpinRecord[];
  studentAccounts: Record<string, StudentAccount>;
  passwordResetRequests: PasswordResetRequest[];
  missions: Mission[];
  customDocs: Record<string, LessonData>;
  aiSettings: AiPrecheckSettings;
  attendanceSessions: AttendanceSession[];
  attendanceRecords: AttendanceRecord[];
  attendanceSecrets: Record<string, AttendanceSecret>;
  attNowMs: number;
  globalTimer: GlobalTimerState | null;
  adminLabel: string;
  onGradebookChange: (next: GradebookConfig) => void;
  onBackToPortal: () => void;
  onEnterStudentView: () => void;
  onOpenSecondScreenInPlace: () => void;
  onOpenProjectGuide: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  sessions,
  violations,
  syncStatus,
  blockedCollections = [],
  roster,
  tests,
  questions,
  projectGuide,
  gradebook,
  allFeedback,
  bonusSubmissions,
  labSubmissions,
  wheelSpins,
  studentAccounts,
  passwordResetRequests = [],
  missions,
  customDocs,
  aiSettings,
  attendanceSessions = [],
  attendanceRecords = [],
  attendanceSecrets = {},
  attNowMs,
  globalTimer,
  adminLabel,
  onGradebookChange,
  onBackToPortal,
  onEnterStudentView,
  onOpenSecondScreenInPlace,
  onOpenProjectGuide,
}) => {
  const [activeTab, setActiveTab] = useState<'live' | 'schedule' | 'course' | 'missions' | 'roster' | 'questions'>('live');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'violations'>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSession, setSelectedSession] = useState<StudentSession | null>(null);

  // Roster & Attendance state
  const [newGroupName, setNewGroupName] = useState('');
  const [selectedRosterGroupId, setSelectedRosterGroupId] = useState<string>(roster[0]?.id || '');
  const [rosterSubTab, setRosterSubTab] = useState<'attendance' | 'students'>('attendance');
  const [bulkStudentsText, setBulkStudentsText] = useState('');
  const [rosterSaveMsg, setRosterSaveMsg] = useState<string | null>(null);
  const [showRulesHelp, setShowRulesHelp] = useState(false);
  const [rulesCopied, setRulesCopied] = useState(false);

  const [attTitle, setAttTitle] = useState('');
  const [attDurationMin, setAttDurationMin] = useState<number>(90);
  const [attRequireCode, setAttRequireCode] = useState<boolean>(true);
  const [attRestrictIp, setAttRestrictIp] = useState<boolean>(true);
  const [attActionLoading, setAttActionLoading] = useState<boolean>(false);
  const [attMsg, setAttMsg] = useState<string | null>(null);
  const [confirmDeleteAttId, setConfirmDeleteAttId] = useState<string | null>(null);

  // Global timer form
  const [timerMinutes, setTimerMinutes] = useState<number>(15);
  const [timerGoalsText, setTimerGoalsText] = useState<string>(
    'Завершить текущую миссию\nОтправить ссылку на GitHub'
  );
  const [timerMsg, setTimerMsg] = useState<string | null>(null);

  // Test creation & schedule state
  const [showNewTestForm, setShowNewTestForm] = useState(false);
  const [newTestTitle, setNewTestTitle] = useState('');
  const [newTestDesc, setNewTestDesc] = useState('');
  const [newTestDuration, setNewTestDuration] = useState<number>(20);
  const [newTestSections, setNewTestSections] = useState<string[]>([]);
  const [testsSaveMsg, setTestsSaveMsg] = useState<string | null>(null);

  // Question Constructor state
  const [qSearch, setQSearch] = useState('');
  const [qSectionFilter, setQSectionFilter] = useState('all');
  const [editingQuestion, setEditingQuestion] = useState<Question | null | 'new'>(null);
  const [qSaveMsg, setQSaveMsg] = useState<string | null>(null);
  const [confirmResetQ, setConfirmResetQ] = useState(false);
  const importFileRef = useRef<HTMLInputElement | null>(null);

  const [guideSaveMsg, setGuideSaveMsg] = useState<string | null>(null);

  // Gradebook tab state
  const [gradebookGroupId, setGradebookGroupId] = useState<string>(roster[0]?.id || '');
  const [gradebookSearch, setGradebookSearch] = useState<string>('');
  const [gradebookMsg, setGradebookMsg] = useState<string | null>(null);
  const [submissionFilter, setSubmissionFilter] = useState<'pending' | 'returned' | 'all'>('pending');
  const [returningSubId, setReturningSubId] = useState<string | null>(null);
  const [returnComment, setReturnComment] = useState<string>('');
  const [checkingSubId, setCheckingSubId] = useState<string | null>(null);
  const [subCheckErrorMap, setSubCheckErrorMap] = useState<Record<string, string>>({});
  const [aiPanelOpen, setAiPanelOpen] = useState<boolean>(false);
  const [aiDraft, setAiDraft] = useState<AiPrecheckSettings>(aiSettings);
  const [aiSaving, setAiSaving] = useState<boolean>(false);
  const [aiSaveMsg, setAiSaveMsg] = useState<string | null>(null);
  const [serverKeyStatus, setServerKeyStatus] = useState<ServerAiKeyStatus | null>(null);
  const [loadingKeyStatus, setLoadingKeyStatus] = useState<boolean>(false);

  useEffect(() => {
    setAiDraft(aiSettings);
  }, [aiSettings]);

  const refreshServerKeys = async (overrideUrl?: string) => {
    setLoadingKeyStatus(true);
    try {
      const status = await fetchServerAiKeyStatus(
        overrideUrl !== undefined ? overrideUrl : aiDraft.backendBaseUrl
      );
      setServerKeyStatus(status);
    } catch {
      setServerKeyStatus({
        serverReachable: false,
        gemini: false,
        gigachat: false,
        openaiCompat: false,
      });
    } finally {
      setLoadingKeyStatus(false);
    }
  };

  useEffect(() => {
    if (aiPanelOpen && !serverKeyStatus) {
      void refreshServerKeys(aiDraft.backendBaseUrl);
    }
  }, [aiPanelOpen, serverKeyStatus]);

  const handleSaveAiConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = aiDraft.backendBaseUrl.trim();
    if (
      rawUrl &&
      !rawUrl.startsWith('https://') &&
      !rawUrl.startsWith('http://localhost') &&
      !rawUrl.startsWith('http://127.0.0.1')
    ) {
      setAiSaveMsg('URL сервера должен начинаться с https:// (или оставьте поле пустым).');
      return;
    }
    setAiSaving(true);
    setAiSaveMsg(null);
    try {
      const saved = await saveAiSettings(aiDraft);
      setAiDraft(saved);
      void refreshServerKeys(saved.backendBaseUrl);
      setAiSaveMsg('Способ подключения и параметры проверки сохранены в БД.');
    } catch {
      setAiSaveMsg('Сохранено локально (проверьте права записи Firestore).');
    } finally {
      setAiSaving(false);
      window.setTimeout(() => setAiSaveMsg(null), 4000);
    }
  };
  const [gradebookReturnModal, setGradebookReturnModal] = useState<{
    group: string;
    studentName: string;
    workKey: string;
  } | null>(null);
  const [gradebookReturnComment, setGradebookReturnComment] = useState<string>('');
  const [gradebookReturning, setGradebookReturning] = useState<boolean>(false);
  const [batchColKey, setBatchColKey] = useState<string>('lab_0');
  const [batchGradeVal, setBatchGradeVal] = useState<string>('5');

  // MMIS Step-by-Step Transfer Assistant state
  const [mmisModalOpen, setMmisModalOpen] = useState<boolean>(false);
  const [mmisColKey, setMmisColKey] = useState<string>('lab_0');
  const [mmisOnlyNonEmpty, setMmisOnlyNonEmpty] = useState<boolean>(false);
  const [mmisTransferredMap, setMmisTransferredMap] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(MMIS_TRANSFERRED_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Test score edit state inside Student Detail Modal
  const [modalScoreDraft, setModalScoreDraft] = useState<string>('');

  const allQuestionSections = useMemo(
    () => Array.from(new Set(questions.map((q) => q.section))),
    [questions]
  );

  const filteredQuestions = useMemo(() => {
    const query = qSearch.trim().toLowerCase();
    return questions.filter((q) => {
      if (qSectionFilter !== 'all' && q.section !== qSectionFilter) return false;
      if (
        query &&
        !q.title.toLowerCase().includes(query) &&
        !q.desc.toLowerCase().includes(query) &&
        !q.section.toLowerCase().includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [questions, qSearch, qSectionFilter]);

  const nextQuestionId = useMemo(
    () => questions.reduce((max, q) => Math.max(max, q.id), 0) + 1,
    [questions]
  );

  const persistQuestions = async (next: Question[], msg: string) => {
    try {
      await saveQuestions(next);
      setQSaveMsg(msg);
    } catch {
      setQSaveMsg('Сохранено локально (проверьте права записи Firestore для вопросов).');
    }
    window.setTimeout(() => setQSaveMsg(null), 4000);
  };

  const handleSaveQuestionFromModal = async (saved: Question) => {
    const exists = questions.some((q) => q.id === saved.id);
    const next = exists
      ? questions.map((q) => (q.id === saved.id ? saved : q))
      : [...questions, saved];
    setEditingQuestion(null);
    await persistQuestions(
      next,
      exists ? `Задание #${saved.id} обновлено.` : `Добавлено новое задание #${saved.id}.`
    );
  };

  const handleDuplicateQuestion = async (q: Question) => {
    const clone: Question = {
      ...q,
      id: nextQuestionId,
      title: `${q.title} (копия)`,
    };
    const next = [...questions, clone];
    await persistQuestions(next, `Создана копия задания #${clone.id}.`);
  };

  const handleDeleteQuestion = async (id: number) => {
    if (questions.length <= 1) return;
    const next = questions.filter((q) => q.id !== id);
    await persistQuestions(next, `Задание #${id} удалено.`);
  };

  const handleExportQuestionsJson = () => {
    const blob = new Blob([JSON.stringify(questions, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `godot-questions-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportQuestionsJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        setQSaveMsg('Ошибка: JSON-файл не содержит массив вопросов.');
        return;
      }
      await persistQuestions(parsed as Question[], `Импортировано вопросов: ${parsed.length}.`);
    } catch {
      setQSaveMsg('Ошибка чтения JSON-файла.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUpdateDefenseDate = async (
    groupName: string,
    patch: { date?: string; note?: string }
  ) => {
    const current = projectGuide.groupDates?.[groupName] || { date: '', note: '' };
    const next: ProjectGuideConfig = {
      ...projectGuide,
      groupDates: {
        ...(projectGuide.groupDates || {}),
        [groupName]: { ...current, ...patch },
      },
    };
    try {
      await saveProjectGuide(next);
      setGuideSaveMsg(`Дата защиты для «${groupName}» обновлена.`);
    } catch {
      setGuideSaveMsg('Сохранено локально (проверьте права записи Firestore).');
    }
    window.setTimeout(() => setGuideSaveMsg(null), 3500);
  };

  const persistTests = async (next: TestDefinition[], msg: string) => {
    try {
      await saveTestConfigs(next);
      setTestsSaveMsg(msg);
    } catch {
      setTestsSaveMsg('Сохранено локально (проверьте права записи Firestore для настроек теста).');
    }
    window.setTimeout(() => setTestsSaveMsg(null), 4000);
  };

  const handleToggleGlobalTestLock = async (testId: string) => {
    const target = tests.find((t) => t.id === testId);
    if (!target) return;
    const nextUnlocked = !target.isUnlocked;
    const next = tests.map((t) => (t.id === testId ? { ...t, isUnlocked: nextUnlocked } : t));
    await persistTests(
      next,
      nextUnlocked
        ? `Тест «${target.title}» разблокирован для всех групп.`
        : `Общая разблокировка теста «${target.title}» снята.`
    );
  };

  const handleUpdateTestDuration = async (testId: string, minutes: number) => {
    const clamped = Math.max(1, Math.min(180, Math.round(minutes) || 1));
    const next = tests.map((t) => (t.id === testId ? { ...t, durationMinutes: clamped } : t));
    await persistTests(next, `Таймер обновлён: ${clamped} мин.`);
  };

  const handleUpdateGroupSchedule = async (
    testId: string,
    groupName: string,
    patch: { assigned?: boolean; scheduledAt?: string; unlocked?: boolean },
    msg: string
  ) => {
    const next = tests.map((t) => {
      if (t.id !== testId) return t;
      const current = t.groupSchedules?.[groupName] || {
        assigned: false,
        scheduledAt: '',
        unlocked: false,
      };
      return {
        ...t,
        groupSchedules: {
          ...(t.groupSchedules || {}),
          [groupName]: { ...current, ...patch },
        },
      };
    });
    await persistTests(next, msg);
  };

  const handleCreateTest = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTestTitle.trim();
    if (!title) return;
    const selectedQIds =
      newTestSections.length === 0
        ? []
        : questions.filter((q) => newTestSections.includes(q.section)).map((q) => q.id);

    const created: TestDefinition = {
      id: `test_${Date.now()}`,
      title,
      description:
        newTestDesc.trim() ||
        `Тестовое задание (${selectedQIds.length || questions.length} вопросов).`,
      durationMinutes: Math.max(1, Math.min(180, Number(newTestDuration) || 20)),
      questionIds: selectedQIds,
      isUnlocked: false,
      defaultScheduledAt: '',
      groupSchedules: {},
    };
    const next = [...tests, created];
    setNewTestTitle('');
    setNewTestDesc('');
    setNewTestDuration(20);
    setNewTestSections([]);
    setShowNewTestForm(false);
    await persistTests(next, `Тест «${created.title}» создан (по умолчанию заблокирован).`);
  };

  const handleDeleteTest = async (testId: string) => {
    if (tests.length <= 1) return;
    const next = tests.filter((t) => t.id !== testId);
    await persistTests(next, 'Тест удалён.');
  };

  const activeGradebookGroup =
    roster.find((g) => g.id === gradebookGroupId) || roster[0] || null;

  const persistGradebook = async (next: GradebookConfig, msg?: string) => {
    onGradebookChange(next);
    try {
      await saveGradebook(next);
      if (msg) setGradebookMsg(msg);
    } catch {
      if (msg) setGradebookMsg(`${msg} (локально)`);
    }
    if (msg) {
      window.setTimeout(() => setGradebookMsg(null), 3500);
    }
  };

  const updateStudentGradeField = async (
    groupName: string,
    studentName: string,
    updater: (rec: StudentGradeRecord) => StudentGradeRecord
  ) => {
    const labsTotal = Math.max(1, gradebook.labsCount || 6);
    const key = makeGradebookKey(groupName, studentName);
    const current = normalizeStudentRecord(gradebook.records[key], labsTotal);
    const updated = updater(current);
    const next: GradebookConfig = {
      ...gradebook,
      records: {
        ...gradebook.records,
        [key]: updated,
      },
    };
    await persistGradebook(next);
  };

  const parseGradeSelect = (raw: string): GradeValue => {
    if (raw === 'pass') return 'pass';
    if (raw === '5' || raw === '4' || raw === '3' || raw === '2') return Number(raw) as 2 | 3 | 4 | 5;
    return null;
  };

  const encodeGradeSelect = (val: GradeValue): string => {
    if (val === 'pass') return 'pass';
    if (val === null || val === undefined) return '';
    return String(val);
  };

  const handlePullTestScores = async () => {
    if (!activeGradebookGroup) return;
    const labsTotal = Math.max(1, gradebook.labsCount || 6);
    const nextRecords = { ...gradebook.records };
    let updatedCount = 0;

    for (const studentName of activeGradebookGroup.students) {
      const key = makeGradebookKey(activeGradebookGroup.name, studentName);
      const rec = normalizeStudentRecord(nextRecords[key], labsTotal);
      const studentSessions = sessions.filter(
        (s) =>
          s.status === 'completed' &&
          s.group === activeGradebookGroup.name &&
          s.studentName === studentName &&
          s.percentage !== null
      );
      if (studentSessions.length === 0) continue;

      let changed = false;
      if (gradebook.midtermTestId) {
        const matched = studentSessions
          .filter((s) => (s.testId || 'godot-core-1') === gradebook.midtermTestId)
          .sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0))[0];
        const g5 = matched ? getSessionEffectiveGrade5(matched) : null;
        if (g5 !== null) {
          rec.midtermTest = g5;
          changed = true;
        }
      }
      if (gradebook.finalTestId) {
        const matched = studentSessions
          .filter((s) => (s.testId || 'godot-core-1') === gradebook.finalTestId)
          .sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0))[0];
        const g5 = matched ? getSessionEffectiveGrade5(matched) : null;
        if (g5 !== null) {
          rec.finalTest = g5;
          changed = true;
        }
      }

      if (!gradebook.midtermTestId && !gradebook.finalTestId) {
        const best = studentSessions.sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0))[0];
        const g5 = best ? getSessionEffectiveGrade5(best) : null;
        if (g5 !== null) {
          rec.midtermTest = g5;
          changed = true;
        }
      }

      if (changed) {
        nextRecords[key] = rec;
        updatedCount++;
      }
    }

    await persistGradebook(
      { ...gradebook, records: nextRecords },
      updatedCount > 0
        ? `Обновлены оценки по тестам для ${updatedCount} студентов группы.`
        : 'Подходящих завершённых тестов для этой группы пока нет.'
    );
  };

  const handleCopyGradebookTsv = async () => {
    if (!activeGradebookGroup) return;
    const labsTotal = Math.max(1, gradebook.labsCount || 6);
    const labHeaders = Array.from({ length: labsTotal }, (_, i) => `Л${i + 1}`);
    const headers = [
      'Студент',
      ...labHeaders,
      'Промеж.',
      'Посещ.%',
      'Итоговый тест',
      'Предзащита',
      'Итог',
    ];
    const rows = activeGradebookGroup.students.map((st) => {
      const rec = normalizeStudentRecord(
        gradebook.records[makeGradebookKey(activeGradebookGroup.name, st)],
        labsTotal
      );
      const sum = computeStudentSemesterSummary(rec, gradebook);
      return [
        st,
        ...rec.labs.map((l) => formatGradeValue(l)),
        formatGradeValue(rec.midtermTest),
        rec.attendance !== null ? `${rec.attendance}%` : '—',
        sum.needsFinalTest === false ? 'Освобождён' : formatGradeValue(rec.finalTest),
        formatGradeValue(rec.projectDefense),
        sum.semesterGradeShort,
      ];
    });
    const tsv = [headers, ...rows].map((r) => r.join('\t')).join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      setGradebookMsg('Таблица скопирована — можно вставить прямо в Excel или ММИС.');
    } catch {
      setGradebookMsg('Не удалось скопировать в буфер — используйте кнопку CSV группы.');
    }
    window.setTimeout(() => setGradebookMsg(null), 4000);
  };

  const handleBatchFillEmptyColumn = async () => {
    if (!activeGradebookGroup) return;
    const parsedVal = parseGradeSelect(batchGradeVal);
    if (parsedVal === null) return;
    const labsTotal = Math.max(1, gradebook.labsCount || 6);
    const nextRecords = { ...gradebook.records };
    let changedCount = 0;

    for (const studentName of activeGradebookGroup.students) {
      const key = makeGradebookKey(activeGradebookGroup.name, studentName);
      const rec = normalizeStudentRecord(nextRecords[key], labsTotal);
      let updated = false;
      if (batchColKey.startsWith('lab_')) {
        const idx = Number(batchColKey.replace('lab_', ''));
        if (idx >= 0 && idx < labsTotal && rec.labs[idx] === null) {
          const nextLabs = [...rec.labs];
          nextLabs[idx] = parsedVal;
          rec.labs = nextLabs;
          updated = true;
        }
      } else if (batchColKey === 'midterm' && rec.midtermTest === null && parsedVal !== 'pass') {
        rec.midtermTest = parsedVal;
        updated = true;
      } else if (batchColKey === 'defense' && rec.projectDefense === null) {
        rec.projectDefense = parsedVal;
        updated = true;
      }
      if (updated) {
        nextRecords[key] = rec;
        changedCount++;
      }
    }

    await persistGradebook(
      { ...gradebook, records: nextRecords },
      changedCount > 0
        ? `Оценка «${formatGradeValue(parsedVal)}» выставлена ${changedCount} студентам с пустой ячейкой.`
        : 'У всех студентов группы в этом столбце уже стоят оценки.'
    );
  };

  const getWorkLabelByKey = (workKey: string): string => {
    if (workKey.startsWith('lab_')) {
      return `Лабораторная №${workKey.replace('lab_', '')}`;
    }
    if (workKey === 'project_defense') return 'Предзащита проекта';
    return workKey;
  };

  const getStudentWorkSubmission = (
    groupName: string,
    studentName: string,
    workKey: string
  ): LabSubmission | null => {
    return (
      labSubmissions.find(
        (s) =>
          s.workKey === workKey &&
          doesSubmissionIncludeStudent(s, groupName, studentName)
      ) || null
    );
  };

  const clearGradebookWorkForAuthors = async (
    authors: string[],
    groupName: string,
    workKey: string,
    msg?: string
  ) => {
    const labsTotal = Math.max(1, gradebook.labsCount || 6);
    const nextRecords = { ...gradebook.records };
    for (const authorName of authors) {
      const key = makeGradebookKey(groupName, authorName);
      const current = normalizeStudentRecord(nextRecords[key], labsTotal);
      let updated = current;
      if (workKey.startsWith('lab_')) {
        const idx = Number(workKey.replace('lab_', '')) - 1;
        if (idx >= 0 && idx < current.labs.length) {
          const nextLabs = [...current.labs];
          nextLabs[idx] = null;
          updated = { ...current, labs: nextLabs };
        }
      } else if (workKey === 'project_defense') {
        updated = { ...current, projectDefense: null };
      }
      nextRecords[key] = updated;
    }

    await persistGradebook({ ...gradebook, records: nextRecords }, msg);
  };

  const handleRunTeacherSubPrecheck = async (sub: LabSubmission) => {
    if (!/^https?:\/\//i.test(sub.submissionUrl || '')) {
      setSubCheckErrorMap((prev) => ({
        ...prev,
        [sub.id]:
          'Работа сдана локальным .zip-архивом — повторная проверка с сервера возможна только по публичной ссылке (GitHub / прямой .zip).',
      }));
      return;
    }
    setCheckingSubId(sub.id);
    setSubCheckErrorMap((prev) => {
      const next = { ...prev };
      delete next[sub.id];
      return next;
    });
    try {
      const res = await runLabPrecheck({
        workKey: sub.workKey,
        workLabel: sub.workLabel,
        submissionUrl: sub.submissionUrl,
      });
      if (res.ok) {
        await saveLabAiReview(sub.id, res as LabAiReview);
      } else {
        const errMsg =
          'message' in res && res.message
            ? res.message
            : 'error' in res && res.error
              ? res.error
              : 'Ошибка при проверке работы.';
        setSubCheckErrorMap((prev) => ({
          ...prev,
          [sub.id]: errMsg,
        }));
      }
    } catch (err) {
      setSubCheckErrorMap((prev) => ({
        ...prev,
        [sub.id]:
          err instanceof Error ? err.message : 'Ошибка при проверке работы.',
      }));
    } finally {
      setCheckingSubId(null);
    }
  };

  const handleGradeLabSubmission = async (sub: LabSubmission, grade: GradeValue) => {
    const authors = getSubmissionAuthors(sub);
    await reviewLabSubmission(sub.id, {
      status: 'graded',
      assignedGrade: grade,
      teacherComment: '',
    });

    const labsTotal = Math.max(1, gradebook.labsCount || 6);
    const nextRecords = { ...gradebook.records };
    for (const authorName of authors) {
      const key = makeGradebookKey(sub.group, authorName);
      const current = normalizeStudentRecord(nextRecords[key], labsTotal);
      let updated = current;
      if (sub.workKey.startsWith('lab_')) {
        const idx = Number(sub.workKey.replace('lab_', '')) - 1;
        if (idx >= 0 && idx < current.labs.length) {
          const nextLabs = [...current.labs];
          nextLabs[idx] = grade;
          updated = { ...current, labs: nextLabs };
        }
      } else if (sub.workKey === 'project_defense') {
        updated = { ...current, projectDefense: grade };
      }
      nextRecords[key] = updated;
    }

    await persistGradebook(
      { ...gradebook, records: nextRecords },
      `${authors.join(' + ')} (${sub.workLabel}): выставлена оценка «${formatGradeValue(grade)}» и занесена в ведомость.`
    );
  };

  const handleReturnLabSubmission = async (sub: LabSubmission, comment: string) => {
    const authors = getSubmissionAuthors(sub);
    const trimmedComment = comment.trim() || 'Требуется доработка';
    await reviewLabSubmission(sub.id, {
      status: 'returned',
      assignedGrade: null,
      teacherComment: trimmedComment,
    });
    await clearGradebookWorkForAuthors(
      authors,
      sub.group,
      sub.workKey,
      `${authors.join(' + ')} (${sub.workLabel}): отправлено на доработку.`
    );
  };

  const openGradebookReturnModal = (
    group: string,
    studentName: string,
    workKey = 'lab_1'
  ) => {
    const existing = getStudentWorkSubmission(group, studentName, workKey);
    setGradebookReturnModal({ group, studentName, workKey });
    setGradebookReturnComment(existing?.teacherComment || '');
  };

  const handleSubmitGradebookReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradebookReturnModal) return;
    const { group, studentName, workKey } = gradebookReturnModal;
    const trimmedComment = gradebookReturnComment.trim() || 'Требуется доработка';
    const existingSub = getStudentWorkSubmission(group, studentName, workKey);
    const workLabel = getWorkLabelByKey(workKey);
    const missionIdx = workKey.startsWith('lab_') ? Number(workKey.replace('lab_', '')) - 1 : -1;
    const missionId =
      missionIdx >= 0 && missions[missionIdx]
        ? missions[missionIdx].id
        : workKey === 'project_defense'
          ? 'm10_custom'
          : undefined;

    setGradebookReturning(true);
    try {
      await returnLabWorkByTeacher({
        group,
        studentName,
        workKey,
        workLabel,
        missionId,
        teacherComment: trimmedComment,
        existingSubmission: existingSub,
      });
      const affectedAuthors = existingSub ? getSubmissionAuthors(existingSub) : [studentName];
      await clearGradebookWorkForAuthors(
        affectedAuthors,
        group,
        workKey,
        `${affectedAuthors.join(' + ')} (${workLabel}): отправлено на доработку.`
      );
      setGradebookReturnModal(null);
      setGradebookReturnComment('');
    } finally {
      setGradebookReturning(false);
    }
  };

  const handleClearReturnedStatus = async () => {
    if (!gradebookReturnModal) return;
    const { group, studentName, workKey } = gradebookReturnModal;
    const existingSub = getStudentWorkSubmission(group, studentName, workKey);
    if (!existingSub) {
      setGradebookReturnModal(null);
      return;
    }
    setGradebookReturning(true);
    try {
      if (!existingSub.submissionUrl) {
        await deleteLabSubmission(existingSub.id);
      } else {
        await reviewLabSubmission(existingSub.id, {
          status: 'pending',
          assignedGrade: null,
          teacherComment: '',
        });
      }
      setGradebookMsg(
        `${studentName} (${getWorkLabelByKey(workKey)}): статус доработки снят.`
      );
      window.setTimeout(() => setGradebookMsg(null), 3500);
      setGradebookReturnModal(null);
      setGradebookReturnComment('');
    } finally {
      setGradebookReturning(false);
    }
  };

  const mmisColumnOptions = useMemo(() => {
    const labsTotal = Math.max(1, gradebook.labsCount || 6);
    const cols = Array.from({ length: labsTotal }, (_, i) => ({
      key: `lab_${i}`,
      label: `Лабораторная №${i + 1}`,
    }));
    cols.push(
      { key: 'midterm', label: 'Промежуточный тест' },
      { key: 'attendance', label: 'Посещаемость (%)' },
      { key: 'final', label: 'Итоговый тест №2' },
      { key: 'defense', label: 'Предзащита проекта' },
      { key: 'semester', label: 'Итог за семестр' }
    );
    return cols;
  }, [gradebook.labsCount]);

  const getMmisRowDisplay = (
    studentName: string,
    colKey: string
  ): { display: string; mmisCode: string; hasValue: boolean } => {
    if (!activeGradebookGroup) return { display: '—', mmisCode: 'Ø', hasValue: false };
    const labsTotal = Math.max(1, gradebook.labsCount || 6);
    const rec = normalizeStudentRecord(
      gradebook.records[makeGradebookKey(activeGradebookGroup.name, studentName)],
      labsTotal
    );
    const sum = computeStudentSemesterSummary(rec, gradebook);

    if (colKey.startsWith('lab_')) {
      const idx = Number(colKey.replace('lab_', ''));
      const val = rec.labs[idx] ?? null;
      const text = formatGradeValue(val);
      return { display: text, mmisCode: val === null ? 'Ø' : text, hasValue: val !== null };
    }
    if (colKey === 'midterm') {
      const text = formatGradeValue(rec.midtermTest);
      return {
        display: text,
        mmisCode: rec.midtermTest === null ? 'Ø' : text,
        hasValue: rec.midtermTest !== null,
      };
    }
    if (colKey === 'attendance') {
      return rec.attendance !== null
        ? { display: `${rec.attendance}%`, mmisCode: `${rec.attendance}%`, hasValue: true }
        : { display: '—', mmisCode: 'Ø', hasValue: false };
    }
    if (colKey === 'final') {
      if (sum.needsFinalTest === false) {
        return { display: 'Освобождён', mmisCode: 'У / Осв.', hasValue: true };
      }
      const text = formatGradeValue(rec.finalTest);
      return {
        display: text,
        mmisCode: rec.finalTest === null ? 'Ø' : text,
        hasValue: rec.finalTest !== null,
      };
    }
    if (colKey === 'defense') {
      const text = formatGradeValue(rec.projectDefense);
      return {
        display: text,
        mmisCode: rec.projectDefense === null ? 'Ø' : text,
        hasValue: rec.projectDefense !== null,
      };
    }
    return {
      display: sum.semesterGradeShort,
      mmisCode: sum.semesterGradeShort,
      hasValue: sum.semesterGradeShort !== '—',
    };
  };

  const toggleMmisRowTransferred = (groupName: string, colKey: string, studentName: string) => {
    const k = `${groupName}::${colKey}::${studentName}`;
    setMmisTransferredMap((prev) => {
      const next = { ...prev, [k]: !prev[k] };
      if (!next[k]) delete next[k];
      try {
        localStorage.setItem(MMIS_TRANSFERRED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const resetMmisMarksForGroupCol = (groupName: string, colKey: string) => {
    const prefix = `${groupName}::${colKey}::`;
    setMmisTransferredMap((prev) => {
      const next: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(prefix)) next[k] = v;
      }
      try {
        localStorage.setItem(MMIS_TRANSFERRED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const pendingLabCount = useMemo(
    () => labSubmissions.filter((s) => s.status === 'pending').length,
    [labSubmissions]
  );

  const returnedLabCount = useMemo(
    () => labSubmissions.filter((s) => s.status === 'returned').length,
    [labSubmissions]
  );

  const visibleLabSubmissions = useMemo(() => {
    return labSubmissions.filter((s) => {
      if (submissionFilter === 'pending' && s.status !== 'pending') return false;
      if (submissionFilter === 'returned' && s.status !== 'returned') return false;
      return true;
    });
  }, [labSubmissions, submissionFilter]);

  const groupGradeSummary = useMemo(() => {
    const counts = { g5: 0, g4: 0, g3: 0, gPass: 0, gDebt: 0, gNone: 0 };
    if (!activeGradebookGroup) return counts;
    const labsTotal = Math.max(1, gradebook.labsCount || 6);
    for (const st of activeGradebookGroup.students) {
      const rec = normalizeStudentRecord(
        gradebook.records[makeGradebookKey(activeGradebookGroup.name, st)],
        labsTotal
      );
      const sum = computeStudentSemesterSummary(rec, gradebook);
      if (sum.semesterGradeShort === '5') counts.g5 += 1;
      else if (sum.semesterGradeShort === '4') counts.g4 += 1;
      else if (sum.semesterGradeShort === '3') counts.g3 += 1;
      else if (sum.semesterGradeShort === 'Зачёт') counts.gPass += 1;
      else if (sum.semesterGradeShort === 'Долг' || sum.semesterGradeShort === '2' || sum.semesterGradeShort === 'Незачёт')
        counts.gDebt += 1;
      else counts.gNone += 1;
    }
    return counts;
  }, [activeGradebookGroup, gradebook]);

  const handleExportGradebookCsv = () => {
    if (!activeGradebookGroup) return;
    const labsTotal = Math.max(1, gradebook.labsCount || 6);
    const labHeaders = Array.from({ length: labsTotal }, (_, i) => `Лаб ${i + 1}`);
    const headers = [
      'Студент',
      'Группа',
      ...labHeaders,
      'Промеж. тест',
      'Посещаемость (%)',
      'Статус итогового теста',
      'Итоговый тест',
      'Предзащита проекта',
      'Оценка за семестр',
    ];
    const rows = activeGradebookGroup.students.map((st) => {
      const rec = normalizeStudentRecord(
        gradebook.records[makeGradebookKey(activeGradebookGroup.name, st)],
        labsTotal
      );
      const sum = computeStudentSemesterSummary(rec, gradebook);
      const finalReqLabel =
        sum.needsFinalTest === null
          ? 'Не указана посещ.'
          : sum.needsFinalTest
            ? 'Сдаёт (низкая посещ.)'
            : 'Освобождён';
      return [
        st,
        activeGradebookGroup.name,
        ...rec.labs.map((l) => formatGradeValue(l)),
        formatGradeValue(rec.midtermTest),
        rec.attendance !== null ? `${rec.attendance}%` : '—',
        finalReqLabel,
        sum.needsFinalTest === false ? 'Освобождён' : formatGradeValue(rec.finalTest),
        formatGradeValue(rec.projectDefense),
        sum.semesterGradeLabel,
      ];
    });
    const csv =
      '\uFEFF' +
      [headers, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vedomost-${activeGradebookGroup.name}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const groupNames = useMemo(() => {
    const set = new Set<string>(roster.map((g) => g.name));
    sessions.forEach((s) => set.add(s.group));
    return Array.from(set);
  }, [roster, sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessions.filter((s) => {
      if (groupFilter !== 'all' && s.group !== groupFilter) return false;
      if (statusFilter === 'active' && s.status === 'completed') return false;
      if (statusFilter === 'completed' && s.status !== 'completed') return false;
      if (statusFilter === 'violations' && s.violationsCount === 0) return false;
      if (
        q &&
        !s.studentName.toLowerCase().includes(q) &&
        !s.group.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [sessions, groupFilter, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    const active = filteredSessions.filter((s) => s.status !== 'completed').length;
    const completed = filteredSessions.filter((s) => s.status === 'completed');
    const avgScore =
      completed.length > 0
        ? Math.round(
            completed.reduce((acc, s) => acc + (s.percentage ?? 0), 0) / completed.length
          )
        : null;
    const totalViolations = filteredSessions.reduce((acc, s) => acc + s.violationsCount, 0);
    let g5 = 0;
    let g4 = 0;
    let g3 = 0;
    let g2 = 0;
    for (const s of completed) {
      const g = getSessionEffectiveGrade5(s);
      if (g === 5) g5 += 1;
      else if (g === 4) g4 += 1;
      else if (g === 3) g3 += 1;
      else if (g === 2) g2 += 1;
    }
    return { active, completedCount: completed.length, avgScore, totalViolations, g5, g4, g3, g2 };
  }, [filteredSessions]);

  const handleChangeTestSessionGrade = async (
    session: StudentSession,
    grade5: 2 | 3 | 4 | 5,
    customScore?: number | null
  ) => {
    const nextScore = customScore !== undefined ? customScore : session.score;
    const nextPct =
      customScore !== undefined && customScore !== null && session.totalQuestions > 0
        ? Math.round((customScore / session.totalQuestions) * 100)
        : session.percentage;
    const updated = await updateSessionGrade(session, {
      grade5,
      score: nextScore,
      percentage: nextPct,
    });
    if (selectedSession?.id === session.id) {
      setSelectedSession(updated);
    }
  };

  const exportCsv = () => {
    const headers = [
      'Студент',
      'Группа',
      'Статус',
      'Прогресс',
      'Правильных',
      'Всего',
      'Процент',
      'Оценка',
      'Нарушения',
    ];
    const rows = filteredSessions.map((s) => [
      s.studentName,
      s.group,
      s.status === 'completed'
        ? 'Завершил'
        : s.status === 'violation_paused'
          ? 'Нарушение'
          : 'В процессе',
      `${s.currentQuestion}/${s.totalQuestions}`,
      s.score ?? '',
      s.totalQuestions,
      s.percentage !== null ? `${s.percentage}%` : '',
      s.gradeLabel ?? '',
      s.violationsCount,
    ]);
    const csv =
      '\uFEFF' +
      [headers, ...rows]
        .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `godot-test-results-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeRosterGroup =
    roster.find((g) => g.id === selectedRosterGroupId) || roster[0] || null;

  const persistRoster = async (next: GroupRoster[], msg: string) => {
    try {
      await saveRoster(next);
      setRosterSaveMsg(msg);
    } catch {
      setRosterSaveMsg('Сохранено локально (проверьте права записи Firestore для списка групп).');
    }
    window.setTimeout(() => setRosterSaveMsg(null), 4000);
  };

  const handleAddGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    const id = `grp_${Date.now()}`;
    const next = [...roster, { id, name: trimmed, students: [] }];
    setNewGroupName('');
    setSelectedRosterGroupId(id);
    await persistRoster(next, `Группа «${trimmed}» добавлена.`);
  };

  const handleDeleteGroup = async (id: string) => {
    const next = roster.filter((g) => g.id !== id);
    if (selectedRosterGroupId === id) {
      setSelectedRosterGroupId(next[0]?.id || '');
    }
    await persistRoster(next, 'Группа удалена.');
  };

  const handleAddStudentsBulk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRosterGroup) return;
    const names = bulkStudentsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (names.length === 0) return;

    const existing = new Set(activeRosterGroup.students);
    names.forEach((n) => existing.add(n));
    const merged = Array.from(existing).sort((a, b) => a.localeCompare(b, 'ru'));

    const next = roster.map((g) =>
      g.id === activeRosterGroup.id ? { ...g, students: merged } : g
    );
    setBulkStudentsText('');
    await persistRoster(next, `Список группы «${activeRosterGroup.name}» обновлён.`);
  };

  const handleRemoveStudent = async (groupId: string, studentName: string) => {
    const next = roster.map((g) =>
      g.id === groupId
        ? { ...g, students: g.students.filter((st) => st !== studentName) }
        : g
    );
    await persistRoster(next, `Студент «${studentName}» удалён.`);
  };

  const activeGroupAttendance = useMemo(() => {
    if (!activeRosterGroup) return null;
    return computeGroupAttendanceSummary({
      groupName: activeRosterGroup.name,
      students: activeRosterGroup.students,
      sessions: attendanceSessions,
      records: attendanceRecords,
      nowMs: attNowMs,
    });
  }, [activeRosterGroup, attendanceSessions, attendanceRecords, attNowMs]);

  const activeRunningAttSession = useMemo(() => {
    if (!activeRosterGroup) return null;
    return (
      attendanceSessions.find(
        (s) =>
          s.group.trim() === activeRosterGroup.name.trim() &&
          s.status === 'active' &&
          attNowMs < s.endsAtMs
      ) || null
    );
  }, [activeRosterGroup, attendanceSessions, attNowMs]);

  const handleStartAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRosterGroup) return;
    setAttActionLoading(true);
    setAttMsg(null);
    try {
      const res = await startAttendanceSession({
        group: activeRosterGroup.name,
        title: attTitle,
        durationMinutes: attDurationMin,
        requireCode: attRequireCode,
        restrictToCollegeIp: attRestrictIp,
      });
      setAttTitle('');
      setAttMsg(
        res.ipWarning
          ? `Перекличка запущена (код: ${res.secret.checkCode}). ${res.ipWarning}`
          : `Перекличка для «${activeRosterGroup.name}» запущена на ${attDurationMin} мин.`
      );
    } catch {
      setAttMsg('Не удалось запустить перекличку в Firestore (проверьте правила доступа).');
    } finally {
      setAttActionLoading(false);
    }
  };

  const handleSyncAttendanceToGradebook = async () => {
    const nextGb = applyLiveAttendanceToGradebook(
      gradebook,
      roster,
      attendanceSessions,
      attendanceRecords,
      attNowMs
    );
    await persistGradebook(nextGb);
    setAttMsg('Процент посещаемости синхронизирован с ведомостью и картой студентов.');
    window.setTimeout(() => setAttMsg(null), 4000);
  };

  const handleStartGlobalTimer = async (e: React.FormEvent) => {
    e.preventDefault();
    const goals = timerGoalsText
      .split(/\r?\n/)
      .map((g) => g.trim())
      .filter(Boolean);
    try {
      await triggerGlobalTimer(timerMinutes, goals);
      setTimerMsg('Глобальный таймер запущен для всех студентов.');
    } catch {
      setTimerMsg('Ошибка запуска таймера в Firestore (проверьте права доступа).');
    }
    window.setTimeout(() => setTimerMsg(null), 4000);
  };

  return (
    <div className="min-h-screen bg-[#0F141A] text-[#E6EDF3] flex flex-col">
      <header className="border-b border-[#222D38] bg-[#131A22] px-6 py-4">
        <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBackToPortal}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-[#324252] bg-[#161F28] text-xs font-medium text-[#D7E0E8] hover:border-[#9ED164] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>На портал</span>
            </button>
            <div>
              <div className="text-xs font-mono text-[#9ED164]">
                Панель преподавателя · {adminLabel}
              </div>
              <h1 className="text-lg font-bold text-white">Управление курсом и тестом</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onEnterStudentView}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-[#344656] bg-[#161F28] text-xs font-medium text-[#E6EDF3] hover:border-[#9ED164] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Eye className="w-4 h-4 text-[#E5A454]" />
              <span>Войти как студент</span>
            </button>
            <a
              href="?view=monitor"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#9ED164] text-[#111912] text-xs font-semibold hover:bg-[#B4E07F] transition-colors whitespace-nowrap shrink-0"
            >
              <Monitor className="w-4 h-4" />
              <span>Открыть 2-й экран (новое окно)</span>
            </a>
            <button
              type="button"
              onClick={onOpenSecondScreenInPlace}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-[#344656] bg-[#161F28] text-xs font-medium text-[#E6EDF3] hover:border-[#9ED164] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Maximize2 className="w-4 h-4" />
              <span>Режим 2-го экрана здесь</span>
            </button>
          </div>
        </div>
      </header>

      {/* Navigation Tabs */}
      <div className="border-b border-[#222D38] bg-[#11171E] px-6">
        <div className="max-w-[1400px] mx-auto flex items-center justify-between gap-4 overflow-x-auto">
          <nav className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => setActiveTab('live')}
              className={`py-3.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'live'
                  ? 'border-[#9ED164] text-[#9ED164]'
                  : 'border-transparent text-[#8EA0B0] hover:text-white'
              }`}
            >
              Тест: статистика и нарушения
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('schedule')}
              className={`py-3.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'schedule'
                  ? 'border-[#9ED164] text-[#9ED164]'
                  : 'border-transparent text-[#8EA0B0] hover:text-white'
              }`}
            >
              Доступ и расписание тестов ({tests.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('course')}
              className={`py-3.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'course'
                  ? 'border-[#9ED164] text-[#9ED164]'
                  : 'border-transparent text-[#8EA0B0] hover:text-white'
              }`}
            >
              <span>Ведомость, зачёт и сдачи</span>
              {pendingLabCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#E5A454] text-[#1A1308] text-[10px] font-mono font-bold tabular-nums">
                  {pendingLabCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('missions')}
              className={`py-3.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'missions'
                  ? 'border-[#9ED164] text-[#9ED164]'
                  : 'border-transparent text-[#8EA0B0] hover:text-white'
              }`}
            >
              Редактор миссий ({missions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className={`py-3.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'roster'
                  ? 'border-[#9ED164] text-[#9ED164]'
                  : 'border-transparent text-[#8EA0B0] hover:text-white'
              }`}
            >
              <span>Группы и студенты ({roster.length})</span>
              {passwordResetRequests.length > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-[#E06C75] text-[#1A0D0F] text-[10px] font-mono font-bold tabular-nums">
                  {passwordResetRequests.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('questions')}
              className={`py-3.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'questions'
                  ? 'border-[#9ED164] text-[#9ED164]'
                  : 'border-transparent text-[#8EA0B0] hover:text-white'
              }`}
            >
              Конструктор вопросов ({questions.length})
            </button>
          </nav>

          <div className="flex items-center gap-2 text-xs font-mono shrink-0 py-2">
            <span
              className={`w-2 h-2 rounded-full ${
                syncStatus === 'permission_denied' || blockedCollections.length > 0
                  ? 'bg-[#E06C75]'
                  : syncStatus === 'connected'
                    ? 'bg-[#9ED164]'
                    : 'bg-[#E5A454]'
              }`}
              aria-hidden="true"
            />
            <span className="text-[#8EA0B0]">
              {syncStatus === 'permission_denied' || blockedCollections.length > 0
                ? `Ошибка прав Firestore (${blockedCollections.length > 0 ? blockedCollections.join(', ') : 'тест'})`
                : syncStatus === 'connected'
                  ? 'Firestore подключён'
                  : 'Локальный канал активен'}
            </span>
            <button
              type="button"
              onClick={() => setShowRulesHelp((v) => !v)}
              className={`underline ml-1 cursor-pointer ${
                syncStatus === 'permission_denied' || blockedCollections.length > 0
                  ? 'text-[#E5A454]'
                  : 'text-[#8EA0B0] hover:text-white'
              }`}
            >
              {showRulesHelp ? 'Скрыть правила' : 'Правила Firestore'}
            </button>
          </div>
        </div>
      </div>

      {passwordResetRequests.length > 0 && activeTab !== 'roster' && (
        <div className="bg-[#251A14] border-b border-[#E5A454]/45 px-6 py-2.5">
          <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#F3D3A7]">
              <KeyRound className="w-4 h-4 text-[#E5A454] shrink-0" />
              <span>
                Запросы на сброс пароля от студентов:{' '}
                <strong>
                  {passwordResetRequests
                    .slice(0, 3)
                    .map((r) => `${r.studentName} (${r.group})`)
                    .join(', ')}
                  {passwordResetRequests.length > 3
                    ? ` и ещё ${passwordResetRequests.length - 3}`
                    : ''}
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className="px-3 py-1 rounded bg-[#E5A454] text-[#1A1308] font-semibold hover:bg-[#F0B469] cursor-pointer"
            >
              Открыть запросы
            </button>
          </div>
        </div>
      )}

      {showRulesHelp && (
        <div className="bg-[#1C1812] border-b border-[#E5A454]/40 px-6 py-4">
          <div className="max-w-[1400px] mx-auto text-xs text-[#EBD7B7] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-[#E5A454]">
                Защищённые правила Firestore: оценки, ведомость, тесты после сдачи и пароли редактирует ТОЛЬКО преподаватель (isAdmin)
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(HARDENED_FIRESTORE_RULES).then(() => {
                    setRulesCopied(true);
                    window.setTimeout(() => setRulesCopied(false), 2000);
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded border border-[#E5A454]/60 bg-[#2A2115] text-[#F3D3A7] hover:bg-[#382C1B] cursor-pointer"
              >
                {rulesCopied ? <Check className="w-3.5 h-3.5 text-[#9ED164]" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{rulesCopied ? 'Скопировано' : 'Копировать защищённые правила'}</span>
              </button>
            </div>
            <p>
              Откройте Firebase Console → Firestore Database → Rules, вставьте эти правила и нажмите <strong className="text-white">Publish</strong>. Даже зная публичный ключ проекта, студенты не смогут менять оценки, перезаписывать завершённые тесты, сбрасывать лимиты колеса или чужие пароли — но смогут сдавать работы, проходить тесты, отправлять идеи и заявки на сброс.
            </p>
            <pre className="bg-[#0F141A] p-3 rounded border border-[#344656] font-mono text-[11px] overflow-x-auto max-h-72 text-[#CBEF9C]">
              {HARDENED_FIRESTORE_RULES}
            </pre>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-[1400px] w-full mx-auto p-6">
        {/* TAB 1: Live Test Stats & Violations */}
        {activeTab === 'live' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl border border-[#24303C] bg-[#161E27]">
                <div className="text-xs text-[#8EA0B0] mb-1">Активных сейчас</div>
                <div className="text-2xl font-bold font-mono text-[#7CC4FA] tabular-nums">
                  {stats.active}
                </div>
              </div>
              <div className="p-4 rounded-xl border border-[#24303C] bg-[#161E27]">
                <div className="text-xs text-[#8EA0B0] mb-1">Завершили тест</div>
                <div className="text-2xl font-bold font-mono text-[#9ED164] tabular-nums">
                  {stats.completedCount}
                </div>
              </div>
              <div className="p-4 rounded-xl border border-[#24303C] bg-[#161E27]">
                <div className="text-xs text-[#8EA0B0] mb-1">Средний балл</div>
                <div className="text-2xl font-bold font-mono text-white tabular-nums">
                  {stats.avgScore !== null ? `${stats.avgScore}%` : '—'}
                </div>
              </div>
              <div className="p-4 rounded-xl border border-[#24303C] bg-[#161E27]">
                <div className="text-xs text-[#8EA0B0] mb-1">Зафиксировано нарушений</div>
                <div
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    stats.totalViolations > 0 ? 'text-[#E06C75]' : 'text-[#9ED164]'
                  }`}
                >
                  {stats.totalViolations}
                </div>
              </div>
            </div>

            {/* Grade Breakdown Strip */}
            <div className="p-4 rounded-xl border border-[#24303C] bg-[#141B23] flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-mono text-[#8EA0B0]">
                Распределение оценок по тесту (завершено: {stats.completedCount})
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                <span className="px-2.5 py-1 rounded border border-[#4E7A45] bg-[#1D2D21] text-[#CBEF9C]">
                  «5» Отлично: <strong>{stats.g5}</strong>
                </span>
                <span className="px-2.5 py-1 rounded border border-[#396187] bg-[#172634] text-[#9ED3FF]">
                  «4» Хорошо: <strong>{stats.g4}</strong>
                </span>
                <span className="px-2.5 py-1 rounded border border-[#78572D] bg-[#261E14] text-[#F3D3A7]">
                  «3» Удовлетв.: <strong>{stats.g3}</strong>
                </span>
                <span className="px-2.5 py-1 rounded border border-[#7D3A42] bg-[#2D181B] text-[#FFB8BE]">
                  «2» Не зачтено: <strong>{stats.g2}</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#6C7E8E] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Поиск по имени..."
                    className="bg-[#161E27] border border-[#2A3744] rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                  />
                </div>

                <select
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  className="bg-[#161E27] border border-[#2A3744] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                >
                  <option value="all">Все группы</option>
                  {groupNames.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>

                <div className="inline-flex p-1 rounded-lg bg-[#161E27] border border-[#2A3744]">
                  {(
                    [
                      ['all', 'Все'],
                      ['active', 'В процессе'],
                      ['completed', 'Завершили'],
                      ['violations', 'С нарушениями'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setStatusFilter(val)}
                      className={`px-3 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                        statusFilter === val
                          ? 'bg-[#253240] text-white'
                          : 'text-[#8EA0B0] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={exportCsv}
                disabled={filteredSessions.length === 0}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#344656] bg-[#161E27] text-xs font-medium text-[#E6EDF3] hover:border-[#9ED164] transition-colors disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Скачать CSV</span>
              </button>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <div className="xl:col-span-8 rounded-xl border border-[#24303C] bg-[#161E27] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#24303C] bg-[#121820] text-[11px] font-mono text-[#8EA0B0]">
                        <th className="py-3 px-4 font-medium">Студент</th>
                        <th className="py-3 px-4 font-medium">Группа</th>
                        <th className="py-3 px-4 font-medium">Статус</th>
                        <th className="py-3 px-4 font-medium text-right">Прогресс</th>
                        <th className="py-3 px-4 font-medium text-right">Результат</th>
                        <th className="py-3 px-4 font-medium text-center">Оценка</th>
                        <th className="py-3 px-4 font-medium text-right">Нарушения</th>
                        <th className="py-3 px-4 font-medium text-right">Действия</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1F2A35] text-xs">
                      {filteredSessions.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-12 text-center text-[#7C8D9C]">
                            Нет данных по выбранным фильтрам.
                          </td>
                        </tr>
                      ) : (
                        filteredSessions.map((s) => {
                          const effGrade = getSessionEffectiveGrade5(s);
                          return (
                            <tr
                              key={s.id}
                              onClick={() => {
                                setSelectedSession(s);
                                setModalScoreDraft(s.score !== null ? String(s.score) : '');
                              }}
                              className="hover:bg-[#1C2632] transition-colors cursor-pointer"
                            >
                              <td className="py-3 px-4">
                                <div className="font-semibold text-white">{s.studentName}</div>
                                {s.testTitle && (
                                  <div className="text-[11px] text-[#7C8D9C] truncate max-w-[200px]">
                                    {s.testTitle}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 px-4 text-[#9FB0C0]">{s.group}</td>
                              <td className="py-3 px-4">
                                {s.status === 'violation_paused' && (
                                  <span className="inline-flex items-center gap-1 text-[#FFB8BE] font-medium">
                                    <AlertTriangle className="w-3.5 h-3.5 text-[#E06C75]" />
                                    Нарушение
                                  </span>
                                )}
                                {s.status === 'in_progress' && (
                                  <span className="text-[#7CC4FA] font-medium">В процессе</span>
                                )}
                                {s.status === 'completed' && (
                                  <span className="text-[#9ED164] font-medium">
                                    {s.timedOut ? 'Завершил (таймер)' : 'Завершил'}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#D7E0E8]">
                                {s.currentQuestion}/{s.totalQuestions}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                                {s.percentage !== null ? (
                                  <span
                                    className={
                                      s.percentage >= 50 ? 'text-[#9ED164]' : 'text-[#E06C75]'
                                    }
                                  >
                                    {s.score}/{s.totalQuestions} ({s.percentage}%)
                                  </span>
                                ) : (
                                  <span className="text-[#6C7E8E]">—</span>
                                )}
                              </td>
                              <td
                                className="py-3 px-4 text-center"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {s.status === 'completed' ? (
                                  <div className="inline-flex items-center gap-1">
                                    <select
                                      value={effGrade ?? ''}
                                      onChange={(e) => {
                                        const val = Number(e.target.value) as 2 | 3 | 4 | 5;
                                        if (val === 2 || val === 3 || val === 4 || val === 5) {
                                          void handleChangeTestSessionGrade(s, val);
                                        }
                                      }}
                                      title="Нажмите, чтобы изменить оценку за тест"
                                      className={`rounded border px-2 py-1 text-xs font-mono font-bold cursor-pointer focus:outline-none focus:border-[#9ED164] ${
                                        effGrade === 5
                                          ? 'bg-[#1D2D21] border-[#4E7A45] text-[#CBEF9C]'
                                          : effGrade === 4
                                            ? 'bg-[#172634] border-[#396187] text-[#9ED3FF]'
                                            : effGrade === 3
                                              ? 'bg-[#261E14] border-[#78572D] text-[#F3D3A7]'
                                              : 'bg-[#2D181B] border-[#7D3A42] text-[#FFB8BE]'
                                      }`}
                                    >
                                      <option value={5}>5</option>
                                      <option value={4}>4</option>
                                      <option value={3}>3</option>
                                      <option value={2}>2</option>
                                    </select>
                                    {s.gradeEditedByTeacher && (
                                      <span
                                        title="Оценка скорректирована преподавателем"
                                        className="text-[10px] font-mono text-[#E5A454]"
                                      >
                                        ред.
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[#6C7E8E] font-mono">—</span>
                                )}
                              </td>
                              <td
                                className={`py-3 px-4 text-right font-mono tabular-nums font-bold ${
                                  s.violationsCount > 0 ? 'text-[#E06C75]' : 'text-[#8EA0B0]'
                                }`}
                              >
                                {s.violationsCount}
                              </td>
                              <td
                                className="py-3 px-4 text-right"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => removeSession(s.id)}
                                  title="Удалить запись"
                                  className="p-1.5 rounded text-[#7C8D9C] hover:text-[#E06C75] hover:bg-[#2D181B] transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="xl:col-span-4 rounded-xl border border-[#422328] bg-[#161216] flex flex-col overflow-hidden max-h-[540px]">
                <div className="px-4 py-3.5 border-b border-[#2F1D21] flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#FFB8BE]">
                    <ShieldAlert className="w-4 h-4 text-[#E06C75]" />
                    <span>Журнал нарушений</span>
                  </div>
                  <span className="font-mono text-xs text-[#C78C92] tabular-nums">
                    {violations.length}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-[#28191C]">
                  {violations.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#8EA0B0]">
                      Нарушений пока нет. Попытки покинуть окно теста появятся здесь мгновенно.
                    </div>
                  ) : (
                    violations.map((v) => (
                      <div key={v.id} className="px-4 py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-white">{v.studentName}</span>
                          <span className="font-mono text-[#E5A454] tabular-nums">
                            {v.timestamp}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#9FB0C0]">
                          {v.group} · Вопрос {v.questionNumber}
                        </div>
                        <div className="text-xs text-[#FFB8BE]">{v.label}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 1.5: Test Access, Group Scheduling & Timer */}
        {activeTab === 'schedule' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-white">
                  Управление тестами, таймером и датами по группам
                </h2>
                <p className="text-xs text-[#9FB0C0] mt-0.5">
                  По умолчанию тесты заблокированы. Назначьте дату проведения для каждой группы и нажимайте «Разблокировать», когда группа готова к началу работы.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewTestForm((v) => !v)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#9ED164] text-[#111912] text-xs font-semibold hover:bg-[#B4E07F] transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{showNewTestForm ? 'Скрыть форму' : 'Добавить новый тест'}</span>
              </button>
            </div>

            {testsSaveMsg && (
              <div className="p-3 rounded-lg border border-[#5D8247] bg-[#213124] text-xs text-[#CBEF9C]">
                {testsSaveMsg}
              </div>
            )}

            {showNewTestForm && (
              <form
                onSubmit={handleCreateTest}
                className="p-5 rounded-xl border border-[#344656] bg-[#161E27] space-y-4"
              >
                <h3 className="text-sm font-bold text-white">Создание нового теста</h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-2">
                    <label className="block text-xs font-mono text-[#8EA0B0] mb-1">
                      Название теста
                    </label>
                    <input
                      type="text"
                      required
                      value={newTestTitle}
                      onChange={(e) => setNewTestTitle(e.target.value)}
                      placeholder="Например: Рубежный контроль №2 — Физика и UI"
                      className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono text-[#8EA0B0] mb-1">
                      Таймер на прохождение (мин)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={newTestDuration}
                      onChange={(e) => setNewTestDuration(Number(e.target.value) || 20)}
                      className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#9ED164]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-mono text-[#8EA0B0] mb-1">
                    Описание для студентов
                  </label>
                  <input
                    type="text"
                    value={newTestDesc}
                    onChange={(e) => setNewTestDesc(e.target.value)}
                    placeholder="Кратко укажите темы, входящие в этот тест"
                    className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                  />
                </div>

                <div>
                  <div className="text-xs font-mono text-[#8EA0B0] mb-2">
                    Разделы вопросов (если не выбрано ничего — включаются все {questions.length} заданий)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {allQuestionSections.map((sec) => {
                      const checked = newTestSections.includes(sec);
                      return (
                        <button
                          key={sec}
                          type="button"
                          onClick={() =>
                            setNewTestSections((prev) =>
                              prev.includes(sec) ? prev.filter((s) => s !== sec) : [...prev, sec]
                            )
                          }
                          className={`px-3 py-2 rounded-md border text-left text-xs transition-colors cursor-pointer ${
                            checked
                              ? 'bg-[#213124] border-[#9ED164] text-[#CBEF9C]'
                              : 'bg-[#11171D] border-[#24303C] text-[#9FB0C0] hover:border-[#45586B]'
                          }`}
                        >
                          {sec}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewTestForm(false)}
                    className="px-4 py-2 rounded-md border border-[#344656] text-xs text-[#9FB0C0] hover:text-white cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-md bg-[#9ED164] text-[#111912] text-xs font-semibold hover:bg-[#B4E07F] cursor-pointer"
                  >
                    Создать тест
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-5">
              {tests.map((test) => {
                const qCount =
                  test.questionIds.length > 0 ? test.questionIds.length : questions.length;

                return (
                  <div
                    key={test.id}
                    className="rounded-xl border border-[#2A3744] bg-[#161E27] overflow-hidden"
                  >
                    <div className="p-5 border-b border-[#24303C] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                          <span className="text-[#9ED164]">{qCount} заданий</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              test.isUnlocked ? 'text-[#9ED164]' : 'text-[#E5A454]'
                            }
                          >
                            {test.isUnlocked
                              ? 'Открыт для всех групп'
                              : 'Общий доступ закрыт (по расписанию / кнопке)'}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-white">{test.title}</h3>
                        <p className="text-xs text-[#9FB0C0]">{test.description}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-[#2A3744] bg-[#11171D] text-xs">
                          <Clock className="w-3.5 h-3.5 text-[#E5A454]" />
                          <span className="text-[#8EA0B0]">Таймер (мин):</span>
                          <input
                            type="number"
                            min={1}
                            max={180}
                            value={test.durationMinutes}
                            onChange={(e) =>
                              handleUpdateTestDuration(test.id, Number(e.target.value))
                            }
                            className="w-14 bg-[#0F141A] border border-[#344656] rounded px-2 py-0.5 text-xs font-mono text-white text-center focus:outline-none focus:border-[#9ED164]"
                          />
                        </label>

                        <button
                          type="button"
                          onClick={() => handleToggleGlobalTestLock(test.id)}
                          className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            test.isUnlocked
                              ? 'border border-[#E5A454] bg-[#251E15] text-[#F3D3A7] hover:bg-[#33291D]'
                              : 'bg-[#9ED164] text-[#111912] hover:bg-[#B4E07F]'
                          }`}
                        >
                          {test.isUnlocked ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>Заблокировать для всех</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="w-3.5 h-3.5" />
                              <span>Разблокировать для всех</span>
                            </>
                          )}
                        </button>

                        {tests.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTest(test.id)}
                            title="Удалить тест"
                            className="p-2 rounded-md border border-[#2A3744] text-[#7C8D9C] hover:text-[#E06C75] hover:border-[#E06C75]/40 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Per-group schedule table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#24303C] bg-[#121820] text-[11px] font-mono text-[#8EA0B0]">
                            <th className="py-2.5 px-5 font-medium">Группа</th>
                            <th className="py-2.5 px-4 font-medium">Назначить тест</th>
                            <th className="py-2.5 px-4 font-medium">Дата и время проведения</th>
                            <th className="py-2.5 px-4 font-medium">Как видит студент</th>
                            <th className="py-2.5 px-5 font-medium text-right">Доступ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#1F2A35] text-xs">
                          {roster.map((grp) => {
                            const gs = test.groupSchedules?.[grp.name] || {
                              assigned: false,
                              scheduledAt: '',
                              unlocked: false,
                            };
                            const isOpenForGroup = test.isUnlocked || gs.unlocked;

                            return (
                              <tr key={grp.id} className="hover:bg-[#1A2430]">
                                <td className="py-3 px-5 font-semibold text-white">
                                  {grp.name}
                                </td>
                                <td className="py-3 px-4">
                                  <label className="inline-flex items-center gap-2 cursor-pointer text-[#D7E0E8]">
                                    <input
                                      type="checkbox"
                                      checked={gs.assigned}
                                      onChange={(e) =>
                                        handleUpdateGroupSchedule(
                                          test.id,
                                          grp.name,
                                          { assigned: e.target.checked },
                                          e.target.checked
                                            ? `Тест назначен группе «${grp.name}».`
                                            : `Назначение для группы «${grp.name}» снято.`
                                        )
                                      }
                                      className="accent-[#9ED164] w-4 h-4 rounded"
                                    />
                                    <span>Показывать в расписании</span>
                                  </label>
                                </td>
                                <td className="py-3 px-4">
                                  <div className="flex items-center gap-2">
                                    <CalendarClock className="w-3.5 h-3.5 text-[#8EA0B0] shrink-0" />
                                    <input
                                      type="datetime-local"
                                      value={gs.scheduledAt}
                                      onChange={(e) =>
                                        handleUpdateGroupSchedule(
                                          test.id,
                                          grp.name,
                                          {
                                            assigned: e.target.value ? true : gs.assigned,
                                            scheduledAt: e.target.value,
                                          },
                                          e.target.value
                                            ? `Дата для «${grp.name}» установлена: ${formatScheduledDateRu(e.target.value)}`
                                            : `Дата для «${grp.name}» очищена.`
                                        )
                                      }
                                      className="bg-[#0F141A] border border-[#344656] rounded px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-[#9ED164]"
                                    />
                                    {gs.scheduledAt && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleUpdateGroupSchedule(
                                            test.id,
                                            grp.name,
                                            { scheduledAt: '' },
                                            `Дата для «${grp.name}» сброшена.`
                                          )
                                        }
                                        className="text-[#7C8D9C] hover:text-white cursor-pointer"
                                        title="Очистить дату"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-4 font-mono text-[11px]">
                                  {isOpenForGroup ? (
                                    <span className="text-[#9ED164]">
                                      Открыт{gs.scheduledAt ? ` (${formatScheduledDateRu(gs.scheduledAt)})` : ''}
                                    </span>
                                  ) : gs.scheduledAt ? (
                                    <span className="text-[#E5A454]">
                                      Будет {formatScheduledDateRu(gs.scheduledAt)} (Закрыт)
                                    </span>
                                  ) : (
                                    <span className="text-[#7C8D9C]">Заблокирован</span>
                                  )}
                                </td>
                                <td className="py-3 px-5 text-right">
                                  <button
                                    type="button"
                                    disabled={test.isUnlocked}
                                    onClick={() =>
                                      handleUpdateGroupSchedule(
                                        test.id,
                                        grp.name,
                                        { unlocked: !gs.unlocked },
                                        !gs.unlocked
                                          ? `Доступ для группы «${grp.name}» разблокирован.`
                                          : `Доступ для группы «${grp.name}» закрыт.`
                                      )
                                    }
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                                      gs.unlocked
                                        ? 'border border-[#E5A454]/60 bg-[#251E15] text-[#F3D3A7] hover:bg-[#33291D]'
                                        : 'bg-[#213124] border border-[#5D8247] text-[#CBEF9C] hover:bg-[#9ED164] hover:text-[#111912]'
                                    }`}
                                  >
                                    {gs.unlocked ? (
                                      <>
                                        <Lock className="w-3 h-3" />
                                        <span>Закрыть</span>
                                      </>
                                    ) : (
                                      <>
                                        <Unlock className="w-3 h-3" />
                                        <span>Разблокировать</span>
                                      </>
                                    )}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: Winter Semester Gradebook, Lab Submissions Queue, Attendance, Defense Dates & Classroom Timer */}
        {activeTab === 'course' && (
          <div className="space-y-6">
            {/* Quick Section Summary & Anchor Jump Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-xl border border-[#24303C] bg-[#161E27] text-xs">
              <span className="font-mono text-[#8EA0B0]">Быстрый переход по разделам:</span>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="#admin-feedback-panel"
                  className="px-3 py-1.5 rounded-lg border border-[#32463A] bg-[#11171D] text-[#CBEF9C] hover:border-[#9ED164] font-medium"
                >
                  Идеи уроков: <strong className="font-mono">{allFeedback.length}</strong>
                </a>
                <a
                  href="#admin-bonus-panel"
                  className="px-3 py-1.5 rounded-lg border border-[#2A3744] bg-[#11171D] text-[#D7E0E8] hover:border-[#9ED164] font-medium"
                >
                  Доп. задания: <strong className="font-mono">{bonusSubmissions.length}</strong>
                </a>
                <a
                  href="#admin-wheel-panel"
                  className="px-3 py-1.5 rounded-lg border border-[#4A3B28] bg-[#181410] text-[#F3D3A7] hover:border-[#E5A454] font-medium"
                >
                  Колесо удачи: <strong className="font-mono">{wheelSpins.length}</strong>
                </a>
              </div>
            </div>

            {/* Streamlined Lab & Project Submissions Review Queue */}
            <div className="rounded-xl border border-[#2E4235] bg-[#151D19] overflow-hidden">
              <div className="p-5 border-b border-[#24322B] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#9ED164] mb-1">
                    <span>Очередь сдачи работ из методичек</span>
                    {pendingLabCount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-[#E5A454] text-[#1A1308] text-[10px] font-bold tabular-nums">
                        На проверке: {pendingLabCount}
                      </span>
                    )}
                    {returnedLabCount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-[#2D181B] border border-[#7D3A42] text-[#FFB8BE] text-[10px] font-bold tabular-nums">
                        На доработке: {returnedLabCount}
                      </span>
                    )}
                  </div>
                  <h2 className="text-base font-bold text-white">
                    Приём лабораторных и предзащиты в 1 клик
                  </h2>
                  <p className="text-xs text-[#9FB0C0] mt-0.5">
                    Студенты сдают ссылки в конце каждой методички (один или вдвоём) — оценка ставится всем указанным авторам сразу в ведомость ниже.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAiPanelOpen((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                      aiPanelOpen
                        ? 'border-[#9ED164] bg-[#213124] text-[#CBEF9C]'
                        : 'border-[#2E4235] bg-[#101613] text-[#9FB0C0] hover:text-white hover:border-[#5D8247]'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>
                      Подключение ИИ:{' '}
                      <strong className="text-white">
                        {aiSettings.provider === 'gemini'
                          ? 'Gemini'
                          : aiSettings.provider === 'gigachat'
                            ? 'GigaChat'
                            : aiSettings.provider === 'openai_compat'
                              ? aiSettings.compatPreset
                              : 'Без ИИ'}
                      </strong>
                    </span>
                  </button>

                  <div className="inline-flex p-1 rounded-lg bg-[#101613] border border-[#26352C]">
                    <button
                      type="button"
                      onClick={() => setSubmissionFilter('pending')}
                      className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                        submissionFilter === 'pending'
                          ? 'bg-[#25362B] text-[#CBEF9C]'
                          : 'text-[#8EA0B0] hover:text-white'
                      }`}
                    >
                      На проверке ({pendingLabCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubmissionFilter('returned')}
                      className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                        submissionFilter === 'returned'
                          ? 'bg-[#3B2125] text-[#FFB8BE]'
                          : 'text-[#8EA0B0] hover:text-white'
                      }`}
                    >
                      На доработке ({returnedLabCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubmissionFilter('all')}
                      className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                        submissionFilter === 'all'
                          ? 'bg-[#25362B] text-[#CBEF9C]'
                          : 'text-[#8EA0B0] hover:text-white'
                      }`}
                    >
                      Все ({labSubmissions.length})
                    </button>
                  </div>
                </div>
              </div>

              {aiPanelOpen && (
                <form
                  onSubmit={handleSaveAiConfig}
                  className="p-5 border-b border-[#24322B] bg-[#10161B] space-y-4 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 font-mono text-[#9ED164] font-semibold">
                        <Bot className="w-4 h-4" />
                        <span>Настройка способа проверки и провайдера ИИ (сохраняется в БД)</span>
                      </div>
                      <p className="text-[#9FB0C0] max-w-2xl leading-relaxed">
                        На статическом хостинге (например, <span className="font-mono text-white">github.io</span>) нет Node-сервера и <span className="font-mono text-white">Secrets</span> — поэтому проверка архивов <span className="font-mono text-white">.zip</span> и публичного GitHub автоматически работает прямо в браузере (анализ <span className="font-mono text-white">.tscn</span>, <span className="font-mono text-white">.gd</span> и эвристики ИИ). Чтобы подключить ИИ-модель (Gemini, GigaChat, Groq), разверните сервер-прокси с переменными окружения (Render / Cloudflare Worker / Cloud Run) и вставьте ниже его <span className="font-mono text-white">https://</span> адрес.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={loadingKeyStatus}
                      onClick={() => void refreshServerKeys(aiDraft.backendBaseUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#344656] bg-[#161E27] text-[#D7E0E8] hover:border-[#9ED164] cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loadingKeyStatus ? 'animate-spin' : ''}`} />
                      <span>Проверить сервер</span>
                    </button>
                  </div>

                  {/* External backend URL + Read-only server secret status */}
                  <div className="p-3 rounded-lg border border-[#24303C] bg-[#141B22] space-y-2.5">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                      <div className="md:col-span-8">
                        <label className="block font-mono text-[11px] text-[#8EA0B0] mb-1">
                          URL сервера проверки с секретами (для github.io, опционально)
                        </label>
                        <input
                          type="url"
                          value={aiDraft.backendBaseUrl}
                          onChange={(e) =>
                            setAiDraft({ ...aiDraft, backendBaseUrl: e.target.value })
                          }
                          placeholder="Оставьте пустым для локальной проверки в браузере или укажите https://your-server.onrender.com"
                          className="w-full bg-[#0F141A] border border-[#344656] rounded px-3 py-2 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                        />
                      </div>
                      <div className="md:col-span-4 flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                        <span
                          className={`px-2 py-1 rounded border ${
                            serverKeyStatus?.serverReachable
                              ? 'border-[#4E7A45] bg-[#1D2D21] text-[#CBEF9C]'
                              : 'border-[#78572D] bg-[#251E15] text-[#F3D3A7]'
                          }`}
                        >
                          {serverKeyStatus
                            ? serverKeyStatus.serverReachable
                              ? 'Сервер ИИ: на связи'
                              : 'Статический сайт (работает браузерная проверка)'
                            : 'Проверка связи…'}
                        </span>
                      </div>
                    </div>

                    {serverKeyStatus?.serverReachable && (
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className="text-[#8EA0B0]">Секреты на сервере:</span>
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            serverKeyStatus.gemini
                              ? 'border-[#4E7A45] bg-[#1D2D21] text-[#CBEF9C]'
                              : 'border-[#344656] bg-[#161E27] text-[#8EA0B0]'
                          }`}
                        >
                          GEMINI_API_KEY: {serverKeyStatus.gemini ? 'задан' : 'не задан'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            serverKeyStatus.gigachat
                              ? 'border-[#4E7A45] bg-[#1D2D21] text-[#CBEF9C]'
                              : 'border-[#344656] bg-[#161E27] text-[#8EA0B0]'
                          }`}
                        >
                          GIGACHAT_AUTH_KEY: {serverKeyStatus.gigachat ? 'задан' : 'не задан'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            serverKeyStatus.openaiCompat
                              ? 'border-[#4E7A45] bg-[#1D2D21] text-[#CBEF9C]'
                              : 'border-[#344656] bg-[#161E27] text-[#8EA0B0]'
                          }`}
                        >
                          AI_COMPAT_API_KEY: {serverKeyStatus.openaiCompat ? 'задан' : 'не задан'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Provider selector cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {(
                      [
                        {
                          id: 'gemini',
                          title: 'Gemini API',
                          desc: 'Быстрая проверка через GEMINI_API_KEY',
                        },
                        {
                          id: 'gigachat',
                          title: 'Сбер GigaChat',
                          desc: 'Через GIGACHAT_AUTH_KEY (OAuth)',
                        },
                        {
                          id: 'openai_compat',
                          title: 'Groq / OpenRouter / DeepSeek',
                          desc: 'Через AI_COMPAT_API_KEY',
                        },
                        {
                          id: 'static_only',
                          title: 'Локально без ИИ',
                          desc: 'Анализ сцен и кода без API-ключей',
                        },
                      ] as { id: AiProviderType; title: string; desc: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAiDraft({ ...aiDraft, provider: opt.id })}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                          aiDraft.provider === opt.id
                            ? 'border-[#9ED164] bg-[#1B2A20] text-white'
                            : 'border-[#24303C] bg-[#141B22] text-[#9FB0C0] hover:border-[#3A4D5E]'
                        }`}
                      >
                        <div className="font-bold">{opt.title}</div>
                        <div className="text-[11px] opacity-80 mt-0.5">{opt.desc}</div>
                      </button>
                    ))}
                  </div>

                  {/* Provider-specific DB config fields */}
                  {aiDraft.provider === 'gigachat' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg border border-[#24303C] bg-[#141B22]">
                      <div>
                        <label className="block font-mono text-[11px] text-[#8EA0B0] mb-1">
                          Тариф / Scope GigaChat
                        </label>
                        <select
                          value={aiDraft.gigachatScope}
                          onChange={(e) =>
                            setAiDraft({
                              ...aiDraft,
                              gigachatScope: e.target.value as GigaChatScope,
                            })
                          }
                          className="w-full bg-[#0F141A] border border-[#344656] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                        >
                          <option value="GIGACHAT_API_PERS">GIGACHAT_API_PERS (Физлицо / бесплатный пакет)</option>
                          <option value="GIGACHAT_API_B2B">GIGACHAT_API_B2B (Бизнес)</option>
                          <option value="GIGACHAT_API_CORP">GIGACHAT_API_CORP (Корпоративный)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-mono text-[11px] text-[#8EA0B0] mb-1">
                          Модель GigaChat
                        </label>
                        <input
                          type="text"
                          value={aiDraft.gigachatModel}
                          onChange={(e) =>
                            setAiDraft({ ...aiDraft, gigachatModel: e.target.value })
                          }
                          placeholder="GigaChat"
                          className="w-full bg-[#0F141A] border border-[#344656] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                        />
                      </div>
                    </div>
                  )}

                  {aiDraft.provider === 'openai_compat' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg border border-[#24303C] bg-[#141B22]">
                      <div>
                        <label className="block font-mono text-[11px] text-[#8EA0B0] mb-1">
                          Провайдер (подключён через AI_COMPAT_API_KEY)
                        </label>
                        <select
                          value={aiDraft.compatPreset}
                          onChange={(e) => {
                            const preset = e.target.value as AiCompatPreset;
                            const defaultModels: Record<AiCompatPreset, string> = {
                              groq: 'llama-3.3-70b-versatile',
                              openrouter: 'qwen/qwen-2.5-coder-32b-instruct:free',
                              deepseek: 'deepseek-chat',
                              yandex: 'gpt://<folder_id>/yandexgpt-lite/latest',
                            };
                            setAiDraft({
                              ...aiDraft,
                              compatPreset: preset,
                              compatModel: defaultModels[preset],
                            });
                          }}
                          className="w-full bg-[#0F141A] border border-[#344656] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                        >
                          <option value="groq">Groq (api.groq.com)</option>
                          <option value="openrouter">OpenRouter (openrouter.ai)</option>
                          <option value="deepseek">DeepSeek (api.deepseek.com)</option>
                          <option value="yandex">Yandex AI Studio (llm.api.cloud.yandex.net)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-mono text-[11px] text-[#8EA0B0] mb-1">
                          Имя модели
                        </label>
                        <input
                          type="text"
                          value={aiDraft.compatModel}
                          onChange={(e) =>
                            setAiDraft({ ...aiDraft, compatModel: e.target.value })
                          }
                          placeholder="llama-3.3-70b-versatile"
                          className="w-full bg-[#0F141A] border border-[#344656] rounded px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                        />
                      </div>
                    </div>
                  )}

                  {/* Common check policy fields stored in DB */}
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                    <div className="md:col-span-4 space-y-2 p-3 rounded-lg border border-[#24303C] bg-[#141B22]">
                      <label className="flex items-center gap-2 cursor-pointer text-white font-medium">
                        <input
                          type="checkbox"
                          checked={aiDraft.studentPrecheckEnabled}
                          onChange={(e) =>
                            setAiDraft({
                              ...aiDraft,
                              studentPrecheckEnabled: e.target.checked,
                            })
                          }
                          className="accent-[#9ED164]"
                        />
                        <span>Обязательная проверка для студентов</span>
                      </label>
                      <div>
                        <div className="flex items-center justify-between text-[11px] font-mono text-[#8EA0B0] mb-1">
                          <span>Порог тревоги по ИИ-коду</span>
                          <span className="text-[#E5A454] tabular-nums">{aiDraft.aiThresholdPercent}%</span>
                        </div>
                        <input
                          type="range"
                          min={35}
                          max={95}
                          step={5}
                          value={aiDraft.aiThresholdPercent}
                          onChange={(e) =>
                            setAiDraft({
                              ...aiDraft,
                              aiThresholdPercent: Number(e.target.value),
                            })
                          }
                          className="w-full accent-[#9ED164]"
                        />
                      </div>
                    </div>

                    <div className="md:col-span-8 space-y-1.5">
                      <label className="block font-mono text-[11px] text-[#8EA0B0]">
                        Дополнительные критерии преподавателя (необязательно)
                      </label>
                      <textarea
                        rows={2}
                        value={aiDraft.customTeacherCriteria}
                        onChange={(e) =>
                          setAiDraft({
                            ...aiDraft,
                            customTeacherCriteria: e.target.value,
                          })
                        }
                        placeholder="Например: обязательно снижай балл, если нет коммитов или комментарии в коде на английском от ChatGPT"
                        className="w-full bg-[#0F141A] border border-[#344656] rounded-lg px-3 py-2 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                      />
                    </div>
                  </div>

                  {aiSaveMsg && (
                    <div className="p-2.5 rounded border border-[#5D8247] bg-[#1D2D21] text-[#CBEF9C]">
                      {aiSaveMsg}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAiPanelOpen(false)}
                      className="px-3.5 py-2 rounded-md border border-[#344656] text-[#9FB0C0] hover:text-white cursor-pointer"
                    >
                      Закрыть
                    </button>
                    <button
                      type="submit"
                      disabled={aiSaving}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#9ED164] text-[#111912] font-bold hover:bg-[#B4E07F] cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{aiSaving ? 'Сохранение...' : 'Сохранить настройки в БД'}</span>
                    </button>
                  </div>
                </form>
              )}

              <div className="divide-y divide-[#202B24] max-h-[540px] overflow-y-auto">
                {visibleLabSubmissions.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#8EA0B0]">
                    {submissionFilter === 'pending'
                      ? 'Непроверенных работ сейчас нет.'
                      : submissionFilter === 'returned'
                        ? 'Работ, отправленных на доработку, сейчас нет.'
                        : 'Студенты ещё не отправляли работы через портал.'}
                  </div>
                ) : (
                  visibleLabSubmissions.map((sub) => {
                    const authors = getSubmissionAuthors(sub);
                    const hasHttpLink = /^https?:\/\//i.test(sub.submissionUrl || '');
                    const isCheckingThis = checkingSubId === sub.id;
                    const checkErr = subCheckErrorMap[sub.id];
                    return (
                    <div
                      key={sub.id}
                      className="px-5 py-3.5 space-y-2.5 text-xs"
                    >
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-white">
                              {authors.join(' + ')}
                            </span>
                            <span className="font-mono text-[#8EA0B0]">{sub.group}</span>
                            <span className="px-2 py-0.5 rounded bg-[#1E2B23] border border-[#45634D] text-[#CBEF9C] font-mono">
                              {sub.workLabel}
                            </span>
                            {authors.length === 2 && (
                              <span className="px-2 py-0.5 rounded bg-[#1B2531] border border-[#38597C] text-[#9ED3FF] font-mono">
                                Вдвоём
                              </span>
                            )}
                            {sub.status === 'graded' && sub.assignedGrade && (
                              <span className="px-2 py-0.5 rounded bg-[#213124] border border-[#5D8247] text-[#9ED164] font-mono font-bold">
                                Оценка: {formatGradeValue(sub.assignedGrade)}
                              </span>
                            )}
                            {sub.status === 'returned' && (
                              <span className="px-2 py-0.5 rounded bg-[#2D181B] border border-[#7D3A42] text-[#FFB8BE] font-mono">
                                На доработке
                              </span>
                            )}
                            {sub.aiReview && (
                              <span
                                className={`px-2 py-0.5 rounded border font-mono tabular-nums ${
                                  sub.aiReview.aiVerdict === 'likely_ai'
                                    ? 'bg-[#2D181B] border-[#7D3A42] text-[#FFB8BE]'
                                    : sub.aiReview.aiVerdict === 'assisted'
                                      ? 'bg-[#251E15] border-[#78572D] text-[#F3D3A7]'
                                      : 'bg-[#1D2D21] border-[#4E7A45] text-[#CBEF9C]'
                                }`}
                              >
                                ~{sub.aiReview.preliminaryGrade} · ИИ {sub.aiReview.aiLikelihoodPercent}%
                              </span>
                            )}
                          </div>
                          {hasHttpLink ? (
                            <a
                              href={sub.submissionUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-block font-mono text-[#7CC4FA] hover:underline break-all"
                            >
                              {sub.submissionUrl}
                            </a>
                          ) : (sub.archiveFileName || sub.submissionUrl) ? (
                            <div className="font-mono text-[#9ED3FF]">
                              Архив: {sub.archiveFileName || sub.submissionUrl.replace(/^archive:\/\//i, '')}
                            </div>
                          ) : null}
                          {sub.note && <div className="text-[#9FB0C0]">Комментарий: {sub.note}</div>}
                          {sub.teacherComment && sub.status === 'returned' && (
                            <div className="text-[#FFB8BE]">Замечание: {sub.teacherComment}</div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {hasHttpLink && (
                            <button
                              type="button"
                              disabled={isCheckingThis}
                              onClick={() => void handleRunTeacherSubPrecheck(sub)}
                              title="Проверить сцены и код проекта через ИИ"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#396187] bg-[#172634] text-[#9ED3FF] hover:border-[#7CC4FA] transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isCheckingThis ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <ShieldCheck className="w-3.5 h-3.5" />
                              )}
                              <span>{sub.aiReview ? 'Перепроверить' : 'ИИ-проверка'}</span>
                            </button>
                          )}
                          {([5, 4, 3, 'pass'] as const).map((g) => (
                            <button
                              key={String(g)}
                              type="button"
                              onClick={() => void handleGradeLabSubmission(sub, g)}
                              className="px-2.5 py-1.5 rounded border border-[#4E7A45] bg-[#1D2D21] text-[#CBEF9C] font-mono font-bold hover:bg-[#9ED164] hover:text-[#111912] transition-colors cursor-pointer"
                            >
                              {g === 'pass' ? 'Зч' : g}
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              if (returningSubId === sub.id) {
                                setReturningSubId(null);
                              } else {
                                setReturningSubId(sub.id);
                                setReturnComment(sub.teacherComment || '');
                              }
                            }}
                            className="px-2.5 py-1.5 rounded border border-[#7D3A42] bg-[#2D181B] text-[#FFB8BE] hover:bg-[#3B2125] cursor-pointer"
                          >
                            Доработка
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteLabSubmission(sub.id)}
                            title="Удалить заявку"
                            className="p-1.5 rounded border border-[#2C3A32] text-[#7C8D9C] hover:text-[#E06C75] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {checkErr && (
                        <div className="p-2.5 rounded border border-[#E5A454]/50 bg-[#251E15] text-[#F3D3A7]">
                          {checkErr}
                        </div>
                      )}

                      {sub.aiReview && (
                        <LabAiReviewCard review={sub.aiReview} compact />
                      )}

                      {returningSubId === sub.id && (
                        <div className="w-full flex items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={returnComment}
                            onChange={(e) => setReturnComment(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleReturnLabSubmission(sub, returnComment).then(() => {
                                  setReturningSubId(null);
                                  setReturnComment('');
                                });
                              }
                            }}
                            placeholder="Что исправить..."
                            className="flex-1 bg-[#0F141A] border border-[#344656] rounded px-2.5 py-1 text-xs text-white focus:outline-none focus:border-[#E06C75]"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              await handleReturnLabSubmission(sub, returnComment);
                              setReturningSubId(null);
                              setReturnComment('');
                            }}
                            className="px-2.5 py-1 rounded bg-[#E06C75] text-[#1A0D0F] font-semibold cursor-pointer"
                          >
                            Вернуть
                          </button>
                        </div>
                      )}
                    </div>
                  );
                  })
                )}
              </div>
            </div>

            {/* Full-Width Group Gradebook Card */}
            <div className="rounded-xl border border-[#24303C] bg-[#161E27] overflow-hidden">
              <div className="p-5 border-b border-[#24303C] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-[#9ED164] mb-1">
                    <GraduationCap className="w-4 h-4" />
                    <span>{gradebook.semesterLabel} · Успеваемость и допуск</span>
                  </div>
                  <h2 className="text-base font-bold text-white">
                    Ведомость студентов по группам
                  </h2>
                  <p className="text-xs text-[#9FB0C0] mt-0.5">
                    Выставляйте оценки за 6 лаб, промежуточный тест, предзащиту и % посещаемости — необходимость итогового теста №2 и итоговая оценка считаются автоматически.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMmisModalOpen(true)}
                    disabled={!activeGradebookGroup}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#9ED164] text-[#111912] text-xs font-bold hover:bg-[#B4E07F] cursor-pointer disabled:opacity-40"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>Перенос в ММИС (по списку)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePullTestScores}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#344656] bg-[#11171D] text-xs font-medium text-[#CBEF9C] hover:border-[#9ED164] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Подтянуть баллы из тестов</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyGradebookTsv()}
                    disabled={!activeGradebookGroup}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#344656] bg-[#11171D] text-xs font-medium text-[#9ED3FF] hover:border-[#7CC4FA] cursor-pointer disabled:opacity-40"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Копировать для Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportGradebookCsv}
                    disabled={!activeGradebookGroup}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#344656] bg-[#11171D] text-xs font-medium text-[#D7E0E8] hover:border-[#9ED164] cursor-pointer disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV группы</span>
                  </button>
                </div>
              </div>

              {/* Semester Rules & Group Tabs */}
              <div className="p-4 border-b border-[#24303C] bg-[#121820] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {roster.map((grp) => (
                      <button
                        key={grp.id}
                        type="button"
                        onClick={() => setGradebookGroupId(grp.id)}
                        className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          activeGradebookGroup?.id === grp.id
                            ? 'bg-[#213124] border-[#9ED164] text-[#CBEF9C]'
                            : 'bg-[#161E27] border-[#2A3744] text-[#9FB0C0] hover:text-white'
                        }`}
                      >
                        {grp.name} ({grp.students.length})
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#6C7E8E] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={gradebookSearch}
                      onChange={(e) => setGradebookSearch(e.target.value)}
                      placeholder="Поиск студента..."
                      className="bg-[#0F141A] border border-[#2A3744] rounded-md pl-8 pr-3 py-1.5 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                    />
                  </div>
                </div>

                {/* Settings Bar: Attendance Threshold & Linked Tests */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-[#24303C] bg-[#0F141A] text-xs">
                    <span className="text-[#8EA0B0]">Порог посещ. (без тест №2):</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={gradebook.attendanceThreshold}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                          persistGradebook({ ...gradebook, attendanceThreshold: val });
                        }}
                        className="w-14 bg-[#161E27] border border-[#344656] rounded px-2 py-0.5 text-xs font-mono text-white text-center focus:outline-none focus:border-[#9ED164]"
                      />
                      <span className="font-mono text-[#8EA0B0]">%</span>
                    </div>
                  </label>

                  <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border border-[#24303C] bg-[#0F141A] text-xs">
                    <span className="text-[#8EA0B0]">Кол-во лаб:</span>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={gradebook.labsCount}
                      onChange={(e) => {
                        const val = Math.max(1, Math.min(12, Number(e.target.value) || 6));
                        persistGradebook({ ...gradebook, labsCount: val });
                      }}
                      className="w-14 bg-[#161E27] border border-[#344656] rounded px-2 py-0.5 text-xs font-mono text-white text-center focus:outline-none focus:border-[#9ED164]"
                    />
                  </label>

                  <label className="flex items-center gap-2 px-3 py-2 rounded-md border border-[#24303C] bg-[#0F141A] text-xs">
                    <span className="text-[#8EA0B0] shrink-0">Промеж.:</span>
                    <select
                      value={gradebook.midtermTestId}
                      onChange={(e) =>
                        persistGradebook({ ...gradebook, midtermTestId: e.target.value })
                      }
                      className="flex-1 min-w-0 bg-[#161E27] border border-[#344656] rounded px-2 py-0.5 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                    >
                      <option value="">Любой пройденный</option>
                      {tests.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex items-center gap-2 px-3 py-2 rounded-md border border-[#24303C] bg-[#0F141A] text-xs">
                    <span className="text-[#8EA0B0] shrink-0">Итоговый:</span>
                    <select
                      value={gradebook.finalTestId}
                      onChange={(e) =>
                        persistGradebook({ ...gradebook, finalTestId: e.target.value })
                      }
                      className="flex-1 min-w-0 bg-[#161E27] border border-[#344656] rounded px-2 py-0.5 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                    >
                      <option value="">Не привязан</option>
                      {tests.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Group Grade Distribution Summary + Batch Column Fill */}
                {activeGradebookGroup && (
                  <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
                      <span className="text-[#8EA0B0]">Итоги группы «{activeGradebookGroup.name}»:</span>
                      <span className="px-2 py-0.5 rounded border border-[#4E7A45] bg-[#1D2D21] text-[#CBEF9C]">
                        «5»: <strong>{groupGradeSummary.g5}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded border border-[#396187] bg-[#172634] text-[#9ED3FF]">
                        «4»: <strong>{groupGradeSummary.g4}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded border border-[#78572D] bg-[#261E14] text-[#F3D3A7]">
                        «3»: <strong>{groupGradeSummary.g3}</strong>
                      </span>
                      {groupGradeSummary.gPass > 0 && (
                        <span className="px-2 py-0.5 rounded border border-[#4E7A45] bg-[#1D2D21] text-[#CBEF9C]">
                          Зачёт: <strong>{groupGradeSummary.gPass}</strong>
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded border border-[#7D3A42] bg-[#2D181B] text-[#FFB8BE]">
                        Долг: <strong>{groupGradeSummary.gDebt}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded border border-[#2A3744] bg-[#0F141A] text-[#8EA0B0]">
                        Нет данных: <strong>{groupGradeSummary.gNone}</strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[#8EA0B0] font-mono">Быстро заполнить:</span>
                      <select
                        value={batchColKey}
                        onChange={(e) => setBatchColKey(e.target.value)}
                        className="bg-[#0F141A] border border-[#344656] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                      >
                        {Array.from({ length: Math.max(1, gradebook.labsCount || 6) }, (_, i) => (
                          <option key={i} value={`lab_${i}`}>
                            Лаб {i + 1}
                          </option>
                        ))}
                        <option value="midterm">Промеж. тест</option>
                        <option value="defense">Предзащита</option>
                      </select>
                      <select
                        value={batchGradeVal}
                        onChange={(e) => setBatchGradeVal(e.target.value)}
                        className="bg-[#0F141A] border border-[#344656] rounded px-2 py-1 text-xs font-mono text-white focus:outline-none focus:border-[#9ED164]"
                      >
                        <option value="5">5</option>
                        <option value="4">4</option>
                        <option value="3">3</option>
                        <option value="pass">Зч</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => void handleBatchFillEmptyColumn()}
                        className="px-2.5 py-1 rounded border border-[#4E7A45] bg-[#1D2D21] text-[#CBEF9C] font-medium hover:bg-[#9ED164] hover:text-[#111912] transition-colors cursor-pointer"
                      >
                        Проставить пустым
                      </button>
                    </div>
                  </div>
                )}

                {gradebookMsg && (
                  <div className="p-2.5 rounded border border-[#5D8247] bg-[#213124] text-xs text-[#CBEF9C]">
                    {gradebookMsg}
                  </div>
                )}
              </div>

              {/* Group Gradebook Table */}
              {activeGradebookGroup ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#24303C] bg-[#121820] text-[11px] font-mono text-[#8EA0B0]">
                        <th className="py-3 px-4 font-medium min-w-[170px]">Студент</th>
                        {Array.from({ length: Math.max(1, gradebook.labsCount || 6) }, (_, i) => (
                          <th key={i} className="py-3 px-1.5 font-medium text-center">
                            Л{i + 1}
                          </th>
                        ))}
                        <th className="py-3 px-2 font-medium text-center">Промеж.</th>
                        <th className="py-3 px-2 font-medium text-center">Посещ.%</th>
                        <th className="py-3 px-3 font-medium min-w-[160px]">Итоговый тест №2</th>
                        <th className="py-3 px-2 font-medium text-center">Предзащита</th>
                        <th className="py-3 px-4 font-medium min-w-[175px]">Итог за семестр</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1F2A35] text-xs">
                      {activeGradebookGroup.students
                        .filter((st) =>
                          gradebookSearch.trim()
                            ? st.toLowerCase().includes(gradebookSearch.trim().toLowerCase())
                            : true
                        )
                        .map((studentName) => {
                          const labsTotal = Math.max(1, gradebook.labsCount || 6);
                          const key = makeGradebookKey(activeGradebookGroup.name, studentName);
                          const rec = normalizeStudentRecord(gradebook.records[key], labsTotal);
                          const summary = computeStudentSemesterSummary(rec, gradebook);

                          const gradeCellSelectClass = (val: GradeValue) =>
                            `rounded border px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:border-[#9ED164] cursor-pointer ${
                              val === 5 || val === 'pass'
                                ? 'bg-[#1D2D21] border-[#4E7A45] text-[#CBEF9C]'
                                : val === 4
                                  ? 'bg-[#172634] border-[#396187] text-[#9ED3FF]'
                                  : val === 3
                                    ? 'bg-[#261E14] border-[#78572D] text-[#F3D3A7]'
                                    : val === 2
                                      ? 'bg-[#2D181B] border-[#7D3A42] text-[#FFB8BE]'
                                      : 'bg-[#0F141A] border-[#2A3744] text-[#7C8D9C]'
                            }`;

                          return (
                            <tr key={studentName} className="hover:bg-[#1A2430]">
                              <td className="py-2.5 px-4 font-semibold text-white">
                                <div className="flex items-center justify-between gap-2">
                                  <span>{studentName}</span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openGradebookReturnModal(
                                        activeGradebookGroup.name,
                                        studentName,
                                        'lab_1'
                                      )
                                    }
                                    title="Отправить лабораторную на доработку"
                                    className="p-1 rounded border border-[#2A3744] text-[#7C8D9C] hover:border-[#7D3A42] hover:text-[#FFB8BE] transition-colors cursor-pointer shrink-0"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                  </button>
                                </div>
                              </td>

                              {rec.labs.map((labVal, idx) => {
                                const workKey = `lab_${idx + 1}`;
                                const sub = getStudentWorkSubmission(
                                  activeGradebookGroup.name,
                                  studentName,
                                  workKey
                                );
                                const isReturned = labVal === null && sub?.status === 'returned';
                                const isPending = labVal === null && sub?.status === 'pending';

                                return (
                                  <td key={idx} className="py-2.5 px-1 text-center align-top">
                                    <div className="flex flex-col items-center">
                                      <select
                                        value={encodeGradeSelect(labVal)}
                                        onChange={async (e) => {
                                          const raw = e.target.value;
                                          if (raw === 'return') {
                                            openGradebookReturnModal(
                                              activeGradebookGroup.name,
                                              studentName,
                                              workKey
                                            );
                                            return;
                                          }
                                          const parsed = parseGradeSelect(raw);
                                          await updateStudentGradeField(
                                            activeGradebookGroup.name,
                                            studentName,
                                            (prev) => {
                                              const nextLabs = [...prev.labs];
                                              nextLabs[idx] = parsed;
                                              return { ...prev, labs: nextLabs };
                                            }
                                          );
                                          if (
                                            parsed !== null &&
                                            sub &&
                                            (sub.status === 'returned' || sub.status === 'pending')
                                          ) {
                                            await reviewLabSubmission(sub.id, {
                                              status: 'graded',
                                              assignedGrade: parsed,
                                              teacherComment: '',
                                            });
                                          }
                                        }}
                                        className={
                                          isReturned
                                            ? 'rounded border px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:border-[#E06C75] cursor-pointer bg-[#2D181B] border-[#7D3A42] text-[#FFB8BE]'
                                            : gradeCellSelectClass(labVal)
                                        }
                                      >
                                        <option value="">—</option>
                                        <option value="5">5</option>
                                        <option value="4">4</option>
                                        <option value="3">3</option>
                                        <option value="2">2</option>
                                        <option value="pass">Зч</option>
                                        <option value="return">На доработку...</option>
                                      </select>
                                      {isReturned && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            openGradebookReturnModal(
                                              activeGradebookGroup.name,
                                              studentName,
                                              workKey
                                            )
                                          }
                                          title={sub?.teacherComment || 'На доработке'}
                                          className="mt-1 px-1.5 py-0.5 rounded bg-[#2D181B] border border-[#7D3A42] text-[10px] font-mono text-[#FFB8BE] hover:border-[#E06C75] cursor-pointer"
                                        >
                                          Дораб.
                                        </button>
                                      )}
                                      {isPending && (
                                        <div
                                          title={sub?.submissionUrl || 'Отправлено на проверку'}
                                          className="mt-1 text-[10px] font-mono text-[#E5A454]"
                                        >
                                          Сдано
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                );
                              })}

                              <td className="py-2.5 px-2 text-center">
                                <select
                                  value={encodeGradeSelect(rec.midtermTest)}
                                  onChange={(e) =>
                                    updateStudentGradeField(
                                      activeGradebookGroup.name,
                                      studentName,
                                      (prev) => ({
                                        ...prev,
                                        midtermTest: parseGradeSelect(e.target.value),
                                      })
                                    )
                                  }
                                  className={gradeCellSelectClass(rec.midtermTest)}
                                >
                                  <option value="">—</option>
                                  <option value="5">5</option>
                                  <option value="4">4</option>
                                  <option value="3">3</option>
                                  <option value="2">2</option>
                                </select>
                              </td>

                              <td className="py-2.5 px-2 text-center">
                                <input
                                  type="number"
                                  min={0}
                                  max={100}
                                  placeholder="—"
                                  value={rec.attendance === null ? '' : rec.attendance}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const parsed =
                                      raw === ''
                                        ? null
                                        : Math.max(0, Math.min(100, Math.round(Number(raw))));
                                    updateStudentGradeField(
                                      activeGradebookGroup.name,
                                      studentName,
                                      (prev) => ({ ...prev, attendance: parsed })
                                    );
                                  }}
                                  className={`w-14 rounded border px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:border-[#9ED164] tabular-nums ${
                                    rec.attendance === null
                                      ? 'bg-[#0F141A] border-[#2A3744] text-[#7C8D9C]'
                                      : rec.attendance >= gradebook.attendanceThreshold
                                        ? 'bg-[#1D2D21] border-[#4E7A45] text-[#CBEF9C]'
                                        : 'bg-[#261E14] border-[#78572D] text-[#F3D3A7]'
                                  }`}
                                />
                              </td>

                              <td className="py-2.5 px-3">
                                {summary.needsFinalTest === null ? (
                                  <span className="text-[11px] font-mono text-[#7C8D9C]">
                                    Укажите посещ. %
                                  </span>
                                ) : summary.needsFinalTest === false ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#1D2D21] border border-[#4E7A45] text-[11px] font-mono text-[#CBEF9C]">
                                    Освобождён
                                  </span>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] font-mono text-[#F3D3A7]">
                                      Сдаёт:
                                    </span>
                                    <select
                                      value={encodeGradeSelect(rec.finalTest)}
                                      onChange={(e) =>
                                        updateStudentGradeField(
                                          activeGradebookGroup.name,
                                          studentName,
                                          (prev) => ({
                                            ...prev,
                                            finalTest: parseGradeSelect(e.target.value),
                                          })
                                        )
                                      }
                                      className={gradeCellSelectClass(rec.finalTest)}
                                    >
                                      <option value="">—</option>
                                      <option value="5">5</option>
                                      <option value="4">4</option>
                                      <option value="3">3</option>
                                      <option value="2">2</option>
                                    </select>
                                  </div>
                                )}
                              </td>

                              <td className="py-2.5 px-2 text-center align-top">
                                {(() => {
                                  const defSub = getStudentWorkSubmission(
                                    activeGradebookGroup.name,
                                    studentName,
                                    'project_defense'
                                  );
                                  const defReturned =
                                    rec.projectDefense === null && defSub?.status === 'returned';
                                  const defPending =
                                    rec.projectDefense === null && defSub?.status === 'pending';

                                  return (
                                    <div className="flex flex-col items-center">
                                      <select
                                        value={encodeGradeSelect(rec.projectDefense)}
                                        onChange={async (e) => {
                                          const raw = e.target.value;
                                          if (raw === 'return') {
                                            openGradebookReturnModal(
                                              activeGradebookGroup.name,
                                              studentName,
                                              'project_defense'
                                            );
                                            return;
                                          }
                                          const parsed = parseGradeSelect(raw);
                                          await updateStudentGradeField(
                                            activeGradebookGroup.name,
                                            studentName,
                                            (prev) => ({
                                              ...prev,
                                              projectDefense: parsed,
                                            })
                                          );
                                          if (
                                            parsed !== null &&
                                            defSub &&
                                            (defSub.status === 'returned' ||
                                              defSub.status === 'pending')
                                          ) {
                                            await reviewLabSubmission(defSub.id, {
                                              status: 'graded',
                                              assignedGrade: parsed,
                                              teacherComment: '',
                                            });
                                          }
                                        }}
                                        className={
                                          defReturned
                                            ? 'rounded border px-1.5 py-1 text-xs font-mono text-center focus:outline-none focus:border-[#E06C75] cursor-pointer bg-[#2D181B] border-[#7D3A42] text-[#FFB8BE]'
                                            : gradeCellSelectClass(rec.projectDefense)
                                        }
                                      >
                                        <option value="">—</option>
                                        <option value="5">5</option>
                                        <option value="4">4</option>
                                        <option value="3">3</option>
                                        <option value="2">2</option>
                                        <option value="pass">Зч</option>
                                        <option value="return">На доработку...</option>
                                      </select>
                                      {defReturned && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            openGradebookReturnModal(
                                              activeGradebookGroup.name,
                                              studentName,
                                              'project_defense'
                                            )
                                          }
                                          title={defSub?.teacherComment || 'На доработке'}
                                          className="mt-1 px-1.5 py-0.5 rounded bg-[#2D181B] border border-[#7D3A42] text-[10px] font-mono text-[#FFB8BE] hover:border-[#E06C75] cursor-pointer"
                                        >
                                          Дораб.
                                        </button>
                                      )}
                                      {defPending && (
                                        <div
                                          title={defSub?.submissionUrl || 'Отправлено на проверку'}
                                          className="mt-1 text-[10px] font-mono text-[#E5A454]"
                                        >
                                          Сдано
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>

                              <td className="py-2.5 px-4">
                                <div className="flex items-center justify-between gap-2">
                                  <div>
                                    <div
                                      className={`font-semibold ${
                                        summary.isEligibleForPass
                                          ? 'text-[#9ED164]'
                                          : summary.semesterGradeShort === 'Долг'
                                            ? 'text-[#FFB8BE]'
                                            : 'text-[#8EA0B0]'
                                      }`}
                                    >
                                      {summary.semesterGradeLabel}
                                    </div>
                                    {summary.missingItems.length > 0 && (
                                      <div className="text-[10px] text-[#7C8D9C] truncate max-w-[150px]">
                                        {summary.missingItems.join(', ')}
                                      </div>
                                    )}
                                  </div>
                                  <select
                                    value={rec.manualSemesterGrade || ''}
                                    onChange={(e) =>
                                      updateStudentGradeField(
                                        activeGradebookGroup.name,
                                        studentName,
                                        (prev) => ({
                                          ...prev,
                                          manualSemesterGrade: e.target.value || null,
                                        })
                                      )
                                    }
                                    title="Авто или ручная корректировка итога"
                                    className="bg-[#0F141A] border border-[#2A3744] rounded px-1.5 py-0.5 text-[11px] font-mono text-[#9FB0C0] focus:outline-none focus:border-[#9ED164]"
                                  >
                                    <option value="">Авто</option>
                                    <option value="5">5</option>
                                    <option value="4">4</option>
                                    <option value="3">3</option>
                                    <option value="2">2</option>
                                    <option value="Зачёт">Зачёт</option>
                                    <option value="Незачёт">Незачёт</option>
                                  </select>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-[#8EA0B0]">
                  Добавьте учебную группу во вкладке «Группы и студенты».
                </div>
              )}
            </div>

            {/* Secondary Row: Global Classroom Timer, Project Defense Dates, Student Feedback */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Global Classroom Timer Control */}
              <div className="p-5 rounded-xl border border-[#24303C] bg-[#161E27] space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#E5A454]" />
                    <span>Общий таймер класса</span>
                  </h2>
                  {globalTimer?.isActive && (
                    <span className="text-xs font-mono text-[#9ED164]">Активен</span>
                  )}
                </div>
                <p className="text-xs text-[#9FB0C0] leading-relaxed">
                  Запускает полноэкранный обратный отсчёт со списком целей у всех студентов на портале одновременно.
                </p>

                {timerMsg && (
                  <div className="p-2.5 rounded border border-[#5D8247] bg-[#213124] text-xs text-[#CBEF9C]">
                    {timerMsg}
                  </div>
                )}

                <form onSubmit={handleStartGlobalTimer} className="space-y-3">
                  <div>
                    <label className="block text-xs font-mono text-[#8EA0B0] mb-1">
                      Длительность (минут)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={timerMinutes}
                      onChange={(e) => setTimerMinutes(Number(e.target.value) || 1)}
                      className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#9ED164]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono text-[#8EA0B0] mb-1">
                      Цели (каждая с новой строки)
                    </label>
                    <textarea
                      rows={3}
                      value={timerGoalsText}
                      onChange={(e) => setTimerGoalsText(e.target.value)}
                      className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 py-2.5 px-3 rounded-md bg-[#E5A454] text-[#1A140C] text-xs font-semibold hover:bg-[#F0B469] cursor-pointer"
                    >
                      Запустить таймер
                    </button>
                    {globalTimer?.isActive && (
                      <button
                        type="button"
                        onClick={() => stopGlobalTimer()}
                        className="px-3 py-2.5 rounded-md bg-[#E06C75] text-[#1A0D0F] text-xs font-semibold hover:bg-[#EA858D] cursor-pointer inline-flex items-center gap-1"
                      >
                        <Square className="w-3.5 h-3.5 fill-current" />
                        <span>Стоп</span>
                      </button>
                    )}
                  </div>
                </form>
              </div>

              {/* Project Defense Dates Quick Card */}
              <div className="p-5 rounded-xl border border-[#24303C] bg-[#161E27] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Presentation className="w-4 h-4 text-[#9ED164]" />
                    <span>Предзащита проектов (1 семестр)</span>
                  </h2>
                  <button
                    type="button"
                    onClick={onOpenProjectGuide}
                    className="text-xs font-mono text-[#9ED164] hover:underline cursor-pointer"
                  >
                    Методичка
                  </button>
                </div>
                <p className="text-xs text-[#9FB0C0] leading-relaxed">
                  Назначьте индивидуальные даты предзащиты презентаций для каждой группы.
                </p>
                {guideSaveMsg && (
                  <div className="p-2.5 rounded border border-[#5D8247] bg-[#213124] text-xs text-[#CBEF9C]">
                    {guideSaveMsg}
                  </div>
                )}
                <div className="space-y-2.5">
                  {roster.map((grp) => {
                    const entry = projectGuide.groupDates?.[grp.name] || { date: '', note: '' };
                    return (
                      <div
                        key={grp.id}
                        className="p-3 rounded-lg border border-[#24303C] bg-[#11171D] space-y-2"
                      >
                        <div className="text-xs font-semibold text-white">{grp.name}</div>
                        <input
                          type="datetime-local"
                          value={entry.date}
                          onChange={(e) =>
                            handleUpdateDefenseDate(grp.name, { date: e.target.value })
                          }
                          className="w-full bg-[#0F141A] border border-[#344656] rounded px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-[#9ED164]"
                        />
                        <input
                          type="text"
                          value={entry.note}
                          onChange={(e) =>
                            handleUpdateDefenseDate(grp.name, { note: e.target.value })
                          }
                          placeholder="Ауд. или формат защиты"
                          className="w-full bg-[#0F141A] border border-[#344656] rounded px-2.5 py-1.5 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Feedback list */}
              <div
                id="admin-feedback-panel"
                className="rounded-xl border border-[#24303C] bg-[#161E27] overflow-hidden flex flex-col max-h-[460px]"
              >
                <div className="px-5 py-4 border-b border-[#24303C] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#9ED164]" />
                    <h2 className="text-sm font-bold text-white">Идеи и отзывы студентов</h2>
                  </div>
                  <span className="text-xs font-mono text-[#8EA0B0] tabular-nums">
                    {allFeedback.length}
                  </span>
                </div>
                <div className="divide-y divide-[#1F2A35] overflow-y-auto flex-1">
                  {allFeedback.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[#7C8D9C]">
                      Предложений пока нет.
                    </div>
                  ) : (
                    allFeedback.map((fb) => (
                      <div key={fb.id} className="px-5 py-3.5 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold text-white truncate">
                            {fb.studentName}
                            {fb.group && !fb.studentName.includes(fb.group) ? (
                              <span className="ml-1.5 font-mono text-[#8EA0B0]">({fb.group})</span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {fb.timestampMs > 0 && (
                              <span className="text-[10px] font-mono text-[#6C7E8E]">
                                {new Date(fb.timestampMs).toLocaleDateString('ru-RU')}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => void deleteFeedback(fb.id)}
                              title="Удалить отзыв"
                              className="p-1 rounded text-[#7C8D9C] hover:text-[#E06C75] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-[#B7C5D3] leading-relaxed">{fb.feedback}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Bonus Submissions Overview */}
            <div
              id="admin-bonus-panel"
              className="rounded-xl border border-[#24303C] bg-[#161E27] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-[#24303C] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-[#9ED164]" />
                  <h2 className="text-sm font-bold text-white">
                    Выполненные дополнительные задания ({bonusSubmissions.length})
                  </h2>
                </div>
              </div>
              <div className="divide-y divide-[#1F2A35] max-h-[300px] overflow-y-auto">
                {bonusSubmissions.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#7C8D9C]">
                    Студенты пока не сдавали дополнительное задание.
                  </div>
                ) : (
                  bonusSubmissions.map((b) => (
                    <div
                      key={b.id}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-semibold text-white">
                          {b.studentName} · <span className="text-[#8EA0B0]">{b.group}</span>
                        </div>
                        <div className="text-[#9FB0C0]">
                          {b.kind === 'quiz'
                            ? `Код-челлендж: ${b.score}/${b.total} (${b.percentage}%)`
                            : `Проект GitHub: ${b.note || 'Без комментария'}`}
                        </div>
                        {b.repoLink && (
                          <a
                            href={b.repoLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-block font-mono text-[#7CC4FA] hover:underline break-all"
                          >
                            {b.repoLink}
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="px-2.5 py-1 rounded border border-[#5D8247] bg-[#213124] font-mono text-[11px] text-[#CBEF9C]">
                          {b.gradeLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => void deleteBonusSubmission(b.id)}
                          title="Удалить запись"
                          className="p-1.5 rounded border border-[#344656] bg-[#11171D] text-[#8EA0B0] hover:text-[#E06C75] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Wheel of Fortune Spins Log */}
            <div
              id="admin-wheel-panel"
              className="rounded-xl border border-[#24303C] bg-[#161E27] overflow-hidden"
            >
              <div className="px-5 py-4 border-b border-[#24303C] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#E5A454]" />
                  <h2 className="text-sm font-bold text-white">
                    Журнал «Колеса удачи» ({wheelSpins.length})
                  </h2>
                </div>
              </div>
              <div className="divide-y divide-[#1F2A35] max-h-[300px] overflow-y-auto">
                {wheelSpins.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#7C8D9C]">
                    Студенты пока не крутили колесо удачи.
                  </div>
                ) : (
                  wheelSpins.map((w) => (
                    <div
                      key={w.id}
                      className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-semibold text-white">
                          {w.userName} ·{' '}
                          <span className="text-[#9ED164]">{w.labName}</span> ·{' '}
                          <span className="text-[#E5A454]">{w.tierLabel}</span>
                        </div>
                        <div className={w.won ? 'text-[#9ED164]' : 'text-[#FFB8BE]'}>
                          {w.outcomeText}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`px-2 py-0.5 rounded border font-mono text-[11px] ${
                            w.won
                              ? 'border-[#5D8247] bg-[#213124] text-[#CBEF9C]'
                              : 'border-[#7D3A42] bg-[#2D181B] text-[#FFB8BE]'
                          }`}
                        >
                          {w.won ? 'Победа' : 'Проигрыш'}
                        </span>
                        <span className="font-mono text-[11px] text-[#7C8D9C]">
                          {w.dateKey}
                        </span>
                        <button
                          type="button"
                          onClick={() => void deleteWheelSpin(w.id)}
                          title="Удалить запись"
                          className="p-1.5 rounded border border-[#344656] bg-[#11171D] text-[#8EA0B0] hover:text-[#E06C75] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: Web Mission & Tutorial Editor */}
        {activeTab === 'missions' && (
          <MissionEditorPanel missions={missions} customDocs={customDocs} />
        )}

        {/* TAB 3: Roster Management & Group Attendance */}
        {activeTab === 'roster' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 space-y-4">
              <div className="p-5 rounded-xl border border-[#24303C] bg-[#161E27] space-y-4">
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#9ED164]" />
                  <span>Учебные группы</span>
                </h2>

                <form onSubmit={handleAddGroup} className="flex gap-2">
                  <input
                    type="text"
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="Название группы (напр. ИТ-31)"
                    className="flex-1 bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-md bg-[#9ED164] text-[#111912] text-xs font-semibold hover:bg-[#B4E07F] cursor-pointer inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Добавить</span>
                  </button>
                </form>

                <div className="space-y-2.5">
                  {roster.map((g) => {
                    const hasActiveAtt = attendanceSessions.some(
                      (s) =>
                        s.group.trim() === g.name.trim() &&
                        s.status === 'active' &&
                        attNowMs < s.endsAtMs
                    );
                    const isSelected = activeRosterGroup?.id === g.id;
                    return (
                      <div
                        key={g.id}
                        onClick={() => setSelectedRosterGroupId(g.id)}
                        className={`p-3.5 rounded-lg border cursor-pointer transition-colors space-y-2.5 ${
                          isSelected
                            ? 'bg-[#213124] border-[#9ED164] text-white'
                            : 'bg-[#11171D] border-[#24303C] text-[#D7E0E8] hover:border-[#45586B]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold truncate">{g.name}</span>
                              {hasActiveAtt && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#1B3322] border border-[#5D8247] text-[10px] font-mono text-[#9ED164]">
                                  Идёт перекличка
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-[#8EA0B0] tabular-nums">
                              {g.students.length} студентов
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteGroup(g.id);
                            }}
                            className="p-1.5 text-[#7C8D9C] hover:text-[#E06C75] cursor-pointer"
                            title="Удалить группу"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedRosterGroupId(g.id);
                              setRosterSubTab('attendance');
                            }}
                            className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-semibold border cursor-pointer transition-colors ${
                              hasActiveAtt
                                ? 'bg-[#9ED164] border-[#9ED164] text-[#111912]'
                                : isSelected && rosterSubTab === 'attendance'
                                  ? 'bg-[#1D2D21] border-[#6EA24D] text-[#CBEF9C]'
                                  : 'bg-[#161E27] border-[#2E3C49] text-[#CBEF9C] hover:border-[#9ED164]'
                            }`}
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span>
                              {hasActiveAtt ? 'Открыть перекличку' : 'Проверить посещаемость'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedRosterGroupId(g.id);
                              setRosterSubTab('students');
                            }}
                            className={`px-2.5 py-1.5 rounded text-[11px] font-medium border cursor-pointer transition-colors ${
                              isSelected && rosterSubTab === 'students'
                                ? 'bg-[#1E2A36] border-[#7CC4FA] text-white'
                                : 'bg-[#161E27] border-[#2E3C49] text-[#9FB0C0] hover:text-white'
                            }`}
                          >
                            Состав
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="lg:col-span-8 space-y-4">
              {passwordResetRequests.length > 0 && (
                <div className="p-5 rounded-xl border border-[#E5A454]/50 bg-[#1F1812] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#F3D3A7]">
                      <KeyRound className="w-4 h-4 text-[#E5A454]" />
                      <span>Запросы студентов на сброс пароля ({passwordResetRequests.length})</span>
                    </div>
                    <span className="text-[11px] font-mono text-[#D8C2A2]">
                      После сброса студент сможет задать новый пароль сам
                    </span>
                  </div>
                  <div className="divide-y divide-[#33271B]">
                    {passwordResetRequests.map((req) => (
                      <div
                        key={req.id}
                        className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <span className="font-semibold text-white">{req.studentName}</span>
                          <span className="mx-2 text-[#6C7E8E]">·</span>
                          <span className="font-mono text-[#9ED164]">{req.group}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              await resetStudentAccountPassword(req.accountId);
                              setRosterSaveMsg(
                                `Пароль для «${req.studentName}» сброшен — студент может задать новый при входе.`
                              );
                              window.setTimeout(() => setRosterSaveMsg(null), 4000);
                            }}
                            className="px-3 py-1.5 rounded bg-[#9ED164] text-[#111912] font-semibold hover:bg-[#B4E07F] cursor-pointer"
                          >
                            Сбросить пароль
                          </button>
                          <button
                            type="button"
                            onClick={() => void dismissPasswordResetRequest(req.accountId)}
                            className="px-2.5 py-1.5 rounded border border-[#4A3B28] text-[#D8C2A2] hover:text-white cursor-pointer"
                          >
                            Отклонить
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {rosterSaveMsg && (
                <div className="p-3 rounded-lg border border-[#5D8247] bg-[#213124] text-xs text-[#CBEF9C]">
                  {rosterSaveMsg}
                </div>
              )}

              {activeRosterGroup ? (
                <div className="rounded-xl border border-[#24303C] bg-[#161E27] overflow-hidden">
                  {/* Group Sub-Tabs */}
                  <div className="px-5 py-4 border-b border-[#24303C] bg-[#131A22] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-white">{activeRosterGroup.name}</h2>
                      <p className="text-xs text-[#8EA0B0]">
                        {rosterSubTab === 'attendance'
                          ? 'Перекличка на паре (только ПК в колледже, 1 или +1 сосед) и журнал % посещаемости.'
                          : 'Состав группы, добавление студентов и сброс паролей.'}
                      </p>
                    </div>

                    <div className="inline-flex p-1 rounded-lg bg-[#0F141A] border border-[#24303C]">
                      <button
                        type="button"
                        onClick={() => setRosterSubTab('attendance')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                          rosterSubTab === 'attendance'
                            ? 'bg-[#213124] text-[#CBEF9C]'
                            : 'text-[#8EA0B0] hover:text-white'
                        }`}
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>Посещаемость</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setRosterSubTab('students')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                          rosterSubTab === 'students'
                            ? 'bg-[#1E2A36] text-white'
                            : 'text-[#8EA0B0] hover:text-white'
                        }`}
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Состав ({activeRosterGroup.students.length})</span>
                      </button>
                    </div>
                  </div>

                  {rosterSubTab === 'attendance' ? (
                    <div className="p-5 space-y-5">
                      {attMsg && (
                        <div className="p-3 rounded-lg border border-[#5D8247] bg-[#213124] text-xs text-[#CBEF9C]">
                          {attMsg}
                        </div>
                      )}

                      {/* Active Check-In Session Box OR Launch Form */}
                      {activeRunningAttSession ? (
                        (() => {
                          const secret = attendanceSecrets[activeRunningAttSession.id];
                          const remSec = Math.max(
                            0,
                            Math.floor((activeRunningAttSession.endsAtMs - attNowMs) / 1000)
                          );
                          const rm = Math.floor(remSec / 60);
                          const rs = remSec % 60;
                          const sessRecords = attendanceRecords.filter(
                            (r) => r.sessionId === activeRunningAttSession.id && r.source === 'student_pc'
                          );
                          const checkedNames = activeRosterGroup.students.filter((st) => {
                            const c = activeGroupAttendance?.byStudent[st]?.cells[activeRunningAttSession.id];
                            return c?.status === 'present' || c?.status === 'late';
                          });

                          return (
                            <div className="p-4 rounded-xl border border-[#5D8247] bg-[#131F16] space-y-4">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="px-2 py-0.5 rounded bg-[#213124] border border-[#5D8247] text-[11px] font-mono text-[#9ED164]">
                                      Активна перекличка
                                    </span>
                                    <span className="font-mono text-xs text-[#9FB0C0] tabular-nums">
                                      Осталось: {String(rm).padStart(2, '0')}:{String(rs).padStart(2, '0')}
                                    </span>
                                  </div>
                                  <h3 className="text-sm font-bold text-white mt-1">
                                    {activeRunningAttSession.title} · {activeRosterGroup.name}
                                  </h3>
                                  <div className="text-[11px] font-mono text-[#8EA0B0] mt-0.5">
                                    Отметились: {checkedNames.length} из {activeRosterGroup.students.length}
                                    {activeRunningAttSession.restrictToCollegeIp
                                      ? ` · IP аудитории проверяется`
                                      : ' · Без жёсткой привязки к IP'}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void extendAttendanceSession(activeRunningAttSession, 15)
                                    }
                                    className="px-3 py-1.5 rounded-md border border-[#344656] bg-[#161E27] text-xs font-mono text-[#CBEF9C] hover:border-[#9ED164] cursor-pointer"
                                  >
                                    +15 мин
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void closeAttendanceSession(activeRunningAttSession)
                                    }
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#E06C75] text-[#1A0D0F] text-xs font-bold hover:bg-[#EB838B] cursor-pointer"
                                  >
                                    <Square className="w-3 h-3" />
                                    <span>Завершить пару (проставить Н)</span>
                                  </button>
                                </div>
                              </div>

                              {activeRunningAttSession.requireCode && (
                                <div className="p-3.5 rounded-lg border border-[#324D3A] bg-[#0D1510] flex flex-wrap items-center justify-between gap-3">
                                  <div>
                                    <div className="text-[11px] font-mono text-[#8EA0B0]">
                                      Код пары (продиктуйте или покажите на экране аудитории):
                                    </div>
                                    <div className="text-2xl font-mono font-bold tracking-[0.35em] text-[#CBEF9C] mt-0.5">
                                      {secret?.checkCode || '••••'}
                                    </div>
                                  </div>
                                  {secret?.checkCode && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void navigator.clipboard?.writeText(secret.checkCode);
                                        setAttMsg(`Код ${secret.checkCode} скопирован.`);
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#344656] bg-[#161E27] text-xs text-[#D7E0E8] hover:border-[#9ED164] cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>Копировать код</span>
                                    </button>
                                  )}
                                </div>
                              )}

                              {sessRecords.length > 0 && (
                                <div className="space-y-1.5">
                                  <div className="text-[11px] font-mono text-[#8EA0B0]">
                                    Отметки с ПК студентов в этой сессии:
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {sessRecords.map((rec) => (
                                      <span
                                        key={rec.id}
                                        className="px-2.5 py-1 rounded border border-[#324D3A] bg-[#0F1812] text-[11px] font-mono text-[#CBEF9C]"
                                      >
                                        {rec.students.join(' + ')}
                                        {rec.students.length > 1 ? ' (1 ПК)' : ''}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()
                      ) : (
                        <form
                          onSubmit={handleStartAttendance}
                          className="p-4 rounded-xl border border-[#24303C] bg-[#11171D] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-bold text-white flex items-center gap-2">
                              <Clock className="w-4 h-4 text-[#9ED164]" />
                              <span>Запустить проверку посещаемости на паре</span>
                            </div>
                            <span className="text-[11px] font-mono text-[#8EA0B0]">
                              Опоздавшие смогут отметиться, пока идёт таймер
                            </span>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                            <div className="md:col-span-5">
                              <label className="block font-mono text-[11px] text-[#8EA0B0] mb-1">
                                Название / дата пары (опционально)
                              </label>
                              <input
                                type="text"
                                value={attTitle}
                                onChange={(e) => setAttTitle(e.target.value)}
                                placeholder={`Например: Пара №${(activeGroupAttendance?.groupSessions.length || 0) + 1}`}
                                className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                              />
                            </div>

                            <div className="md:col-span-4">
                              <label className="block font-mono text-[11px] text-[#8EA0B0] mb-1">
                                Время пары (минут)
                              </label>
                              <div className="flex items-center gap-1.5">
                                {[15, 45, 90].map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => setAttDurationMin(m)}
                                    className={`px-2 py-2 rounded border text-[11px] font-mono cursor-pointer ${
                                      attDurationMin === m
                                        ? 'border-[#9ED164] bg-[#213124] text-[#CBEF9C]'
                                        : 'border-[#344656] bg-[#0F141A] text-[#9FB0C0] hover:text-white'
                                    }`}
                                  >
                                    {m}м
                                  </button>
                                ))}
                                <input
                                  type="number"
                                  min={5}
                                  max={240}
                                  value={attDurationMin}
                                  onChange={(e) =>
                                    setAttDurationMin(
                                      Math.max(5, Math.min(240, Number(e.target.value) || 90))
                                    )
                                  }
                                  className="w-16 bg-[#0F141A] border border-[#344656] rounded px-2 py-2 text-xs font-mono text-white text-center focus:outline-none focus:border-[#9ED164]"
                                />
                              </div>
                            </div>

                            <div className="md:col-span-3">
                              <button
                                type="submit"
                                disabled={attActionLoading || activeRosterGroup.students.length === 0}
                                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-[#9ED164] text-[#111912] text-xs font-bold hover:bg-[#B4E07F] cursor-pointer disabled:opacity-50"
                              >
                                <ClipboardCheck className="w-4 h-4" />
                                <span>{attActionLoading ? 'Запуск...' : 'Проверить'}</span>
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-[#9FB0C0]">
                            <label className="inline-flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={attRequireCode}
                                onChange={(e) => setAttRequireCode(e.target.checked)}
                                className="accent-[#9ED164]"
                              />
                              <span>Требовать 4-значный код пары с экрана</span>
                            </label>
                            <label className="inline-flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={attRestrictIp}
                                onChange={(e) => setAttRestrictIp(e.target.checked)}
                                className="accent-[#9ED164]"
                              />
                              <span>Проверять сеть колледжа (IP вашего кабинета)</span>
                            </label>
                          </div>
                        </form>
                      )}

                      {/* Attendance Matrix Table */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-bold text-white">
                              Журнал посещаемости и расчёт % от общих пар (
                              {activeGroupAttendance?.finishedSessionsCount || 0} завершённых пар)
                            </h3>
                            <p className="text-[11px] text-[#8EA0B0]">
                              Клик по ячейке меняет отметку вручную: + (был) → Н (отсутствовал) → О (опоздал).
                            </p>
                          </div>
                          {(activeGroupAttendance?.finishedSessionsCount || 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => void handleSyncAttendanceToGradebook()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#4E7A45] bg-[#1D2D21] text-xs font-medium text-[#CBEF9C] hover:bg-[#9ED164] hover:text-[#111912] transition-colors cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Сохранить % в ведомость</span>
                            </button>
                          )}
                        </div>

                        {activeRosterGroup.students.length === 0 ? (
                          <div className="p-6 rounded-lg border border-[#24303C] bg-[#11171D] text-center text-xs text-[#8EA0B0]">
                            В группе пока нет студентов. Добавьте список на вкладке «Состав».
                          </div>
                        ) : !activeGroupAttendance || activeGroupAttendance.groupSessions.length === 0 ? (
                          <div className="p-6 rounded-lg border border-[#24303C] bg-[#11171D] text-center text-xs text-[#8EA0B0]">
                            Проверок посещаемости для этой группы ещё не было. Нажмите «Проверить» выше, чтобы начать первую пару.
                          </div>
                        ) : (
                          <div className="overflow-x-auto rounded-lg border border-[#24303C] bg-[#11171D]">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-[#24303C] bg-[#121820] text-[11px] font-mono text-[#8EA0B0]">
                                  <th className="py-2.5 px-3 min-w-[170px] font-medium">Студент</th>
                                  {activeGroupAttendance.groupSessions.map((sess) => {
                                    const finished = isAttendanceSessionFinished(sess, attNowMs);
                                    return (
                                      <th
                                        key={sess.id}
                                        className="py-2 px-2 text-center min-w-[84px] font-medium"
                                      >
                                        <div className="flex flex-col items-center gap-0.5">
                                          <span className="truncate max-w-[90px] text-white" title={sess.title}>
                                            {sess.title}
                                          </span>
                                          <span className="text-[10px] text-[#7C8D9C]">
                                            {new Date(sess.startedAtMs).toLocaleDateString('ru-RU', {
                                              day: '2-digit',
                                              month: '2-digit',
                                            })}
                                            {!finished ? ' · идёт' : ''}
                                          </span>
                                          {confirmDeleteAttId === sess.id ? (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setConfirmDeleteAttId(null);
                                                void deleteAttendanceSession(sess.id, attendanceRecords);
                                              }}
                                              className="px-1.5 py-0.5 rounded bg-[#E06C75] text-[#1A0D0F] text-[10px] font-bold cursor-pointer"
                                            >
                                              Удалить?
                                            </button>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setConfirmDeleteAttId(sess.id);
                                                window.setTimeout(
                                                  () => setConfirmDeleteAttId(null),
                                                  3500
                                                );
                                              }}
                                              title="Удалить эту пару из журнала"
                                              className="text-[#6C7E8E] hover:text-[#E06C75] cursor-pointer"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          )}
                                        </div>
                                      </th>
                                    );
                                  })}
                                  <th className="py-2.5 px-3 text-right min-w-[125px] font-medium">
                                    Посещаемость
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#1D2732]">
                                {activeRosterGroup.students.map((st) => {
                                  const stSum = activeGroupAttendance.byStudent[st];
                                  const pct = stSum?.percentage ?? null;
                                  const passThreshold =
                                    pct !== null && pct >= gradebook.attendanceThreshold;

                                  return (
                                    <tr key={st} className="hover:bg-[#161F29]">
                                      <td className="py-2 px-3 font-medium text-[#E6EDF3]">{st}</td>
                                      {activeGroupAttendance.groupSessions.map((sess) => {
                                        const cell = stSum?.cells[sess.id];
                                        const status = cell?.status || 'waiting';
                                        const nextStatus: AttendanceStatus =
                                          status === 'present'
                                            ? 'absent'
                                            : status === 'absent'
                                              ? 'late'
                                              : 'present';

                                        const badgeCls =
                                          status === 'present'
                                            ? 'bg-[#1D2D21] border-[#4E7A45] text-[#CBEF9C]'
                                            : status === 'late'
                                              ? 'bg-[#261E14] border-[#78572D] text-[#F3D3A7]'
                                              : status === 'absent'
                                                ? 'bg-[#2D181B] border-[#7D3A42] text-[#FFB8BE]'
                                                : 'bg-[#151D25] border-[#2A3744] text-[#7C8D9C]';

                                        const label =
                                          status === 'present'
                                            ? '+'
                                            : status === 'late'
                                              ? 'О'
                                              : status === 'absent'
                                                ? 'Н'
                                                : '⏳';

                                        return (
                                          <td key={sess.id} className="py-2 px-2 text-center">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void setStudentAttendanceOverride({
                                                  sessionId: sess.id,
                                                  group: activeRosterGroup.name,
                                                  studentName: st,
                                                  status: nextStatus,
                                                })
                                              }
                                              title={
                                                cell?.partnerName
                                                  ? `За 1 ПК с ${cell.partnerName}`
                                                  : status === 'waiting'
                                                    ? 'Ожидает отметки студента (клик — отметить вручную)'
                                                    : 'Клик для ручного переключения (+ / Н / О)'
                                              }
                                              className={`inline-flex items-center justify-center min-w-[30px] h-7 px-1.5 rounded border font-mono text-xs font-bold cursor-pointer ${badgeCls}`}
                                            >
                                              {label}
                                            </button>
                                            {cell?.partnerName && (
                                              <div
                                                className="text-[9px] font-mono text-[#7C8D9C] truncate max-w-[78px] mx-auto mt-0.5"
                                                title={`В паре с ${cell.partnerName}`}
                                              >
                                                +1 ПК
                                              </div>
                                            )}
                                          </td>
                                        );
                                      })}
                                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                                        {pct === null ? (
                                          <span className="text-[#7C8D9C]">Идёт 1-я пара</span>
                                        ) : (
                                          <span
                                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-bold ${
                                              passThreshold
                                                ? 'bg-[#1D2D21] border-[#4E7A45] text-[#CBEF9C]'
                                                : 'bg-[#261E14] border-[#78572D] text-[#F3D3A7]'
                                            }`}
                                          >
                                            <span>
                                              {pct}% ({stSum.presentCount}/{stSum.finishedCount})
                                            </span>
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-5 space-y-5">
                      <form onSubmit={handleAddStudentsBulk} className="space-y-2.5">
                        <label className="block text-xs font-mono text-[#8EA0B0]">
                          Добавить студентов (каждое имя с новой строки)
                        </label>
                        <textarea
                          rows={3}
                          value={bulkStudentsText}
                          onChange={(e) => setBulkStudentsText(e.target.value)}
                          placeholder={'Иванов Иван\nПетрова Мария\nСидоров Алексей'}
                          className="w-full bg-[#0F141A] border border-[#344656] rounded-lg px-3.5 py-2.5 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-md bg-[#9ED164] text-[#111912] text-xs font-semibold hover:bg-[#B4E07F] cursor-pointer"
                        >
                          Добавить в группу
                        </button>
                      </form>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-2">
                        {activeRosterGroup.students.map((st) => {
                          const accId = makeStudentAccountId(activeRosterGroup.name, st);
                          const isRegistered = Boolean(studentAccounts[accId]);
                          return (
                            <div
                              key={st}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#11171D] border border-[#24303C] text-xs"
                            >
                              <div className="min-w-0 flex items-center gap-1.5">
                                {isRegistered && (
                                  <span title="Пароль задан" className="inline-flex shrink-0">
                                    <Lock className="w-3 h-3 text-[#9ED164]" />
                                  </span>
                                )}
                                <span className="truncate text-[#E6EDF3]">{st}</span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {isRegistered && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await resetStudentAccountPassword(accId);
                                      setRosterSaveMsg(
                                        `Пароль для «${st}» сброшен — студент сможет задать новый при входе.`
                                      );
                                      window.setTimeout(() => setRosterSaveMsg(null), 4000);
                                    }}
                                    className="px-1.5 py-0.5 rounded border border-[#344656] text-[10px] font-mono text-[#E5A454] hover:border-[#E5A454] cursor-pointer"
                                    title="Сбросить пароль студента"
                                  >
                                    Сброс пароля
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveStudent(activeRosterGroup.id, st)}
                                  className="text-[#7C8D9C] hover:text-[#E06C75] shrink-0 cursor-pointer"
                                  title="Удалить студента"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-8 rounded-xl border border-[#24303C] bg-[#161E27] text-center text-sm text-[#8EA0B0]">
                  Создайте группу слева, чтобы добавить студентов.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: Web Question Constructor */}
        {activeTab === 'questions' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-white">
                  Веб-конструктор вопросов тестирования
                </h2>
                <p className="text-xs text-[#9FB0C0] mt-0.5">
                  Редактируйте существующие задания, создавайте новые вопросы любых форматов или экспортируйте базу в JSON без правки кода.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={importFileRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportQuestionsJson}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => importFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#344656] bg-[#161E27] text-xs font-medium text-[#D7E0E8] hover:border-[#9ED164] cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Импорт JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportQuestionsJson}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#344656] bg-[#161E27] text-xs font-medium text-[#D7E0E8] hover:border-[#9ED164] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Экспорт JSON</span>
                </button>
                {confirmResetQ ? (
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmResetQ(false);
                      await persistQuestions(
                        ALL_DEFAULT_QUESTIONS,
                        'Восстановлены стандартные вопросы (27 базовых + 50 итогового теста).'
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#E06C75] text-[#1A0D0F] text-xs font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Точно сбросить?</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmResetQ(true);
                      window.setTimeout(() => setConfirmResetQ(false), 4000);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#344656] bg-[#161E27] text-xs font-medium text-[#9FB0C0] hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Сброс</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingQuestion('new')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#9ED164] text-[#111912] text-xs font-semibold hover:bg-[#B4E07F] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Добавить вопрос</span>
                </button>
              </div>
            </div>

            {qSaveMsg && (
              <div className="p-3 rounded-lg border border-[#5D8247] bg-[#213124] text-xs text-[#CBEF9C]">
                {qSaveMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-[#6C7E8E] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={qSearch}
                  onChange={(e) => setQSearch(e.target.value)}
                  placeholder="Поиск вопроса по тексту или разделу..."
                  className="w-full bg-[#161E27] border border-[#2A3744] rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                />
              </div>
              <select
                value={qSectionFilter}
                onChange={(e) => setQSectionFilter(e.target.value)}
                className="bg-[#161E27] border border-[#2A3744] rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164]"
              >
                <option value="all">Все разделы ({questions.length})</option>
                {allQuestionSections.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-3">
              {filteredQuestions.map((q) => (
                <div
                  key={q.id}
                  className="p-4 rounded-xl border border-[#24303C] bg-[#161E27] space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-mono text-[#9ED164]">
                      Задание {String(q.id).padStart(2, '0')} · {q.section} · {q.type} ({q.kind})
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingQuestion(q)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#344656] bg-[#11171D] text-xs text-[#D7E0E8] hover:border-[#9ED164] hover:text-white cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Изменить</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicateQuestion(q)}
                        title="Дублировать вопрос"
                        className="p-1.5 rounded border border-[#344656] bg-[#11171D] text-[#8EA0B0] hover:text-white cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {questions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteQuestion(q.id)}
                          title="Удалить вопрос"
                          className="p-1.5 rounded border border-[#344656] bg-[#11171D] text-[#8EA0B0] hover:text-[#E06C75] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <h3 className="text-sm font-bold text-white">{q.title}</h3>
                  <p className="text-xs text-[#9FB0C0]">{q.desc}</p>
                  <div className="text-xs bg-[#11171D] border border-[#24303C] rounded-md p-3 space-y-1">
                    <div className="text-[#9ED164] font-mono break-words">
                      Ключ:{' '}
                      {typeof q.correct === 'object'
                        ? JSON.stringify(q.correct)
                        : String(q.correct)}
                    </div>
                    <div className="text-[#A4B4C4]">{q.explanation}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {editingQuestion !== null && (
        <QuestionEditorModal
          initialQuestion={editingQuestion === 'new' ? null : editingQuestion}
          nextId={nextQuestionId}
          existingSections={allQuestionSections}
          onClose={() => setEditingQuestion(null)}
          onSave={handleSaveQuestionFromModal}
        />
      )}

      {/* Student Detail Modal */}
      {selectedSession && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelectedSession(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-xl border border-[#344656] bg-[#161E27] p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#24303C] pb-4">
              <div>
                <div className="text-xs font-mono text-[#9ED164] mb-1">
                  {selectedSession.group}
                </div>
                <h2 className="text-xl font-bold text-white">{selectedSession.studentName}</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSession(null)}
                className="p-2 rounded-md border border-[#2A3744] text-[#8EA0B0] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#11171D] border border-[#24303C]">
                <div className="text-[#8EA0B0]">Прогресс</div>
                <div className="text-base font-bold font-mono text-white mt-0.5 tabular-nums">
                  {selectedSession.currentQuestion} / {selectedSession.totalQuestions}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#11171D] border border-[#24303C]">
                <div className="text-[#8EA0B0]">Результат</div>
                <div className="text-base font-bold font-mono text-[#9ED164] mt-0.5 tabular-nums">
                  {selectedSession.percentage !== null
                    ? `${selectedSession.score}/${selectedSession.totalQuestions} (${selectedSession.percentage}%)`
                    : 'Ещё не завершён'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#11171D] border border-[#24303C]">
                <div className="text-[#8EA0B0]">Оценка за тест</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {selectedSession.gradeLabel || '—'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#11171D] border border-[#24303C]">
                <div className="text-[#8EA0B0]">Нарушения</div>
                <div className="text-base font-bold font-mono text-[#E06C75] mt-0.5 tabular-nums">
                  {selectedSession.violationsCount}
                </div>
              </div>
            </div>

            {selectedSession.status === 'completed' && (
              <div className="p-4 rounded-lg border border-[#2A3744] bg-[#11171D] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-mono text-[#9ED164]">
                    Корректировка оценки преподавателем
                  </div>
                  {selectedSession.gradeEditedByTeacher && (
                    <span className="text-[11px] font-mono text-[#E5A454]">
                      Изменено вручную
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    {([5, 4, 3, 2] as const).map((g) => {
                      const active = getSessionEffectiveGrade5(selectedSession) === g;
                      return (
                        <button
                          key={g}
                          type="button"
                          onClick={() => void handleChangeTestSessionGrade(selectedSession, g)}
                          className={`px-3.5 py-1.5 rounded border text-xs font-mono font-bold transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#9ED164] border-[#9ED164] text-[#111912]'
                              : 'bg-[#161E27] border-[#344656] text-[#D7E0E8] hover:border-[#9ED164]'
                          }`}
                        >
                          {g}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-[#8EA0B0]">Балл (из {selectedSession.totalQuestions}):</span>
                    <input
                      type="number"
                      min={0}
                      max={selectedSession.totalQuestions}
                      value={modalScoreDraft}
                      onChange={(e) => setModalScoreDraft(e.target.value)}
                      className="w-16 bg-[#0F141A] border border-[#344656] rounded px-2 py-1 text-xs font-mono text-white text-center focus:outline-none focus:border-[#9ED164]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const parsed = Math.max(
                          0,
                          Math.min(
                            selectedSession.totalQuestions,
                            Math.round(Number(modalScoreDraft) || 0)
                          )
                        );
                        const eff = getSessionEffectiveGrade5(selectedSession) ?? 3;
                        void handleChangeTestSessionGrade(selectedSession, eff, parsed);
                      }}
                      className="px-2.5 py-1 rounded border border-[#344656] bg-[#161E27] text-xs text-[#CBEF9C] hover:border-[#9ED164] cursor-pointer"
                    >
                      Применить балл
                    </button>
                  </div>
                </div>
              </div>
            )}

            {selectedSession.violations.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-mono text-[#FFB8BE]">История нарушений</h3>
                <div className="space-y-1.5">
                  {selectedSession.violations.map((v) => (
                    <div
                      key={v.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded bg-[#231417] border border-[#4A282D] text-xs"
                    >
                      <span className="text-[#FFB8BE]">
                        Вопрос {v.questionNumber}: {v.label}
                      </span>
                      <span className="font-mono text-[#E5A454] tabular-nums shrink-0">
                        {v.timestamp}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedSession.details && selectedSession.details.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-mono text-[#8EA0B0]">Детализация по вопросам</h3>
                <div className="space-y-1.5">
                  {selectedSession.details.map((d) => (
                    <div
                      key={d.questionId}
                      className="flex items-start gap-2.5 p-2.5 rounded bg-[#11171D] border border-[#24303C] text-xs"
                    >
                      {d.isCorrect ? (
                        <CheckCircle2 className="w-4 h-4 text-[#9ED164] shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-[#E06C75] shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-white">
                          {d.questionId}. {d.title}
                        </div>
                        <div className="text-[#9FB0C0] font-mono mt-0.5 break-words">
                          Ответ: {d.userAnswerFormatted}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MMIS Step-by-Step Transfer Assistant Modal */}
      {mmisModalOpen && activeGradebookGroup && (() => {
        const allRows = activeGradebookGroup.students.map((st, idx) => {
          const info = getMmisRowDisplay(st, mmisColKey);
          const markKey = `${activeGradebookGroup.name}::${mmisColKey}::${st}`;
          return {
            index: idx + 1,
            studentName: st,
            transferred: Boolean(mmisTransferredMap[markKey]),
            ...info,
          };
        });
        const shownRows = mmisOnlyNonEmpty ? allRows.filter((r) => r.hasValue) : allRows;
        const doneCount = shownRows.filter((r) => r.transferred).length;
        const activeColLabel =
          mmisColumnOptions.find((c) => c.key === mmisColKey)?.label || mmisColKey;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setMmisModalOpen(false)}
          >
            <div
              className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl border border-[#4A683B] bg-[#161E27] shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-5 border-b border-[#24303C] bg-[#131A22] flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-mono text-[#9ED164]">
                    <ClipboardCheck className="w-4 h-4" />
                    <span>Помощник переноса в ММИС · {activeGradebookGroup.name}</span>
                  </div>
                  <h2 className="text-lg font-bold text-white">{activeColLabel}</h2>
                  <p className="text-xs text-[#9FB0C0]">
                    Открывайте выпадающие списки в ММИС по очереди и отмечайте перенесённые строки здесь, чтобы не сбиться.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMmisModalOpen(false)}
                  className="p-2 rounded-md border border-[#2A3744] text-[#8EA0B0] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 border-b border-[#24303C] bg-[#11171D] flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={mmisColKey}
                    onChange={(e) => setMmisColKey(e.target.value)}
                    className="bg-[#0F141A] border border-[#344656] rounded-md px-3 py-1.5 text-xs font-medium text-white focus:outline-none focus:border-[#9ED164]"
                  >
                    {mmisColumnOptions.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>

                  <label className="inline-flex items-center gap-2 text-xs text-[#D7E0E8] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mmisOnlyNonEmpty}
                      onChange={(e) => setMmisOnlyNonEmpty(e.target.checked)}
                      className="accent-[#9ED164] w-4 h-4 rounded"
                    />
                    <span>Только с оценками</span>
                  </label>
                </div>

                <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums">
                  <span className="text-[#9ED164]">
                    Перенесено: {doneCount} / {shownRows.length}
                  </span>
                  {doneCount > 0 && (
                    <button
                      type="button"
                      onClick={() => resetMmisMarksForGroupCol(activeGradebookGroup.name, mmisColKey)}
                      className="px-2.5 py-1 rounded border border-[#344656] text-[#9FB0C0] hover:text-white cursor-pointer"
                    >
                      Сбросить галочки
                    </button>
                  )}
                </div>
              </div>

              <div className="h-1.5 bg-[#0F141A]">
                <div
                  className="h-full bg-[#9ED164] transition-all duration-200"
                  style={{
                    width: `${shownRows.length > 0 ? Math.round((doneCount / shownRows.length) * 100) : 0}%`,
                  }}
                />
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#1F2A35]">
                {shownRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#8EA0B0]">
                    В выбранном столбце пока нет выставленных оценок.
                  </div>
                ) : (
                  shownRows.map((row) => (
                    <button
                      key={row.studentName}
                      type="button"
                      onClick={() =>
                        toggleMmisRowTransferred(
                          activeGradebookGroup.name,
                          mmisColKey,
                          row.studentName
                        )
                      }
                      className={`w-full px-5 py-3 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
                        row.transferred
                          ? 'bg-[#131C16] opacity-65'
                          : 'hover:bg-[#1C2530]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                            row.transferred
                              ? 'bg-[#9ED164] border-[#9ED164] text-[#111912]'
                              : 'border-[#45586B] bg-[#0F141A]'
                          }`}
                        >
                          {row.transferred && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <span className="font-mono text-xs text-[#7C8D9C] tabular-nums w-6 shrink-0">
                          {String(row.index).padStart(2, '0')}
                        </span>
                        <span
                          className={`text-sm font-semibold truncate ${
                            row.transferred ? 'line-through text-[#8EA0B0]' : 'text-white'
                          }`}
                        >
                          {row.studentName}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-[11px] font-mono text-[#7C8D9C]">
                          в ММИС:
                        </span>
                        <span
                          className={`min-w-[44px] text-center px-2.5 py-1 rounded border font-mono text-sm font-bold tabular-nums ${
                            row.display === '5' || row.display === 'Зч' || row.display === 'Зачёт' || row.display === 'Освобождён'
                              ? 'bg-[#1D2D21] border-[#4E7A45] text-[#CBEF9C]'
                              : row.display === '4'
                                ? 'bg-[#172634] border-[#396187] text-[#9ED3FF]'
                                : row.display === '3'
                                  ? 'bg-[#261E14] border-[#78572D] text-[#F3D3A7]'
                                  : row.display === '2' || row.display === 'Долг'
                                    ? 'bg-[#2D181B] border-[#7D3A42] text-[#FFB8BE]'
                                    : 'bg-[#0F141A] border-[#2A3744] text-[#7C8D9C]'
                          }`}
                        >
                          {row.mmisCode}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Gradebook Return-for-Revision Modal */}
      {gradebookReturnModal && (() => {
        const labsTotal = Math.max(1, gradebook.labsCount || 6);
        const workOpts = [
          ...Array.from({ length: labsTotal }, (_, i) => ({
            key: `lab_${i + 1}`,
            label: `Лабораторная №${i + 1}`,
          })),
          { key: 'project_defense', label: 'Предзащита проекта' },
        ];
        const currentExistingSub = getStudentWorkSubmission(
          gradebookReturnModal.group,
          gradebookReturnModal.studentName,
          gradebookReturnModal.workKey
        );
        const quickPresets = [
          'Не запускается проект',
          'Выполнены не все этапы',
          'Нет ссылки / не открывается',
          'Доработать код по методичке',
        ];

        return (
          <div
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => !gradebookReturning && setGradebookReturnModal(null)}
          >
            <form
              onSubmit={handleSubmitGradebookReturn}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-xl border border-[#7D3A42] bg-[#161E27] shadow-2xl overflow-hidden"
            >
              <div className="p-5 border-b border-[#24303C] bg-[#1D1316] flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-[#FFB8BE] mb-1">
                    <RotateCcw className="w-4 h-4" />
                    <span>Отправка работы на доработку</span>
                  </div>
                  <h2 className="text-base font-bold text-white">
                    {gradebookReturnModal.studentName} · {gradebookReturnModal.group}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setGradebookReturnModal(null)}
                  className="p-1.5 rounded-md border border-[#344656] text-[#8EA0B0] hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div>
                  <label className="block font-mono text-[#8EA0B0] mb-1.5">
                    Работа из курса
                  </label>
                  <select
                    value={gradebookReturnModal.workKey}
                    onChange={(e) => {
                      const nextKey = e.target.value;
                      const nextSub = getStudentWorkSubmission(
                        gradebookReturnModal.group,
                        gradebookReturnModal.studentName,
                        nextKey
                      );
                      setGradebookReturnModal({
                        ...gradebookReturnModal,
                        workKey: nextKey,
                      });
                      setGradebookReturnComment(nextSub?.teacherComment || '');
                    }}
                    className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs text-white focus:outline-none focus:border-[#E06C75]"
                  >
                    {workOpts.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {currentExistingSub?.submissionUrl && (
                  <div className="p-2.5 rounded border border-[#24303C] bg-[#11171D] space-y-1">
                    <div className="text-[11px] font-mono text-[#8EA0B0]">
                      Отправленная работа ({getSubmissionAuthors(currentExistingSub).join(' + ')}):
                    </div>
                    {/^https?:\/\//i.test(currentExistingSub.submissionUrl) ? (
                      <a
                        href={currentExistingSub.submissionUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#7CC4FA] font-mono break-all hover:underline"
                      >
                        {currentExistingSub.submissionUrl}
                      </a>
                    ) : (
                      <div className="text-[#9ED3FF] font-mono">
                        Архив:{' '}
                        {currentExistingSub.archiveFileName ||
                          currentExistingSub.submissionUrl.replace(/^archive:\/\//i, '')}
                      </div>
                    )}
                    {currentExistingSub.aiReview && (
                      <div className="text-[11px] font-mono text-[#E5A454] pt-0.5">
                        ИИ-проверка: ~{currentExistingSub.aiReview.preliminaryGrade} · риск ИИ{' '}
                        {currentExistingSub.aiReview.aiLikelihoodPercent}%
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="font-mono text-[#8EA0B0]">Быстрые замечания:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {quickPresets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setGradebookReturnComment(preset)}
                        className="px-2.5 py-1 rounded border border-[#344656] bg-[#11171D] text-[11px] text-[#D7E0E8] hover:border-[#E06C75] hover:text-white cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-mono text-[#8EA0B0] mb-1.5">
                    Что нужно исправить (увидит студент)
                  </label>
                  <textarea
                    rows={3}
                    value={gradebookReturnComment}
                    onChange={(e) => setGradebookReturnComment(e.target.value)}
                    placeholder="Например: добавьте проверку столкновений и перезалейте сцену..."
                    className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#E06C75]"
                  />
                </div>

                <div className="text-[11px] text-[#9FB0C0]">
                  Если в ведомости за эту работу уже стояла оценка, она будет снята до повторной сдачи.
                </div>
              </div>

              <div className="px-5 py-4 border-t border-[#24303C] bg-[#11171D] flex flex-wrap items-center justify-between gap-2">
                {currentExistingSub?.status === 'returned' ? (
                  <button
                    type="button"
                    disabled={gradebookReturning}
                    onClick={() => void handleClearReturnedStatus()}
                    className="px-3 py-2 rounded-md border border-[#344656] text-xs text-[#9FB0C0] hover:text-white cursor-pointer disabled:opacity-40"
                  >
                    Снять статус доработки
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={gradebookReturning}
                    onClick={() => setGradebookReturnModal(null)}
                    className="px-3.5 py-2 rounded-md border border-[#344656] text-xs text-[#9FB0C0] hover:text-white cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={gradebookReturning}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#E06C75] text-[#1A0D0F] text-xs font-bold hover:bg-[#EB8A92] cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{gradebookReturning ? 'Сохранение...' : 'Отправить на доработку'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        );
      })()}
    </div>
  );
};
