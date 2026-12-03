import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  Skull,
  Users,
} from 'lucide-react';
import { GroupRoster } from '../data/defaultRoster';
import {
  doesSubmissionIncludeStudent,
  fetchLessonDoc,
  getSubmissionAuthors,
  LabAiReview,
  LabPrecheckResponse,
  LabSubmission,
  LessonData,
  Mission,
  submitLabWork,
  triggerGlobalTimer,
} from '../services/courseService';
import { LabAiReviewCard, LabPrecheckPanel } from './LabPrecheckPanel';
import {
  formatGradeValue,
  GradebookConfig,
  makeGradebookKey,
  normalizeStudentRecord,
} from '../services/telemetryService';

const STEPS_STORAGE_KEY = 'mobile_godot_steps_progress_v1';

interface LessonViewProps {
  docName: string;
  missions: Mission[];
  roster: GroupRoster[];
  gradebook: GradebookConfig;
  labSubmissions: LabSubmission[];
  lockedStudent: { group: string; studentName: string } | null;
  isAdmin: boolean;
  studentPrecheckEnabled?: boolean;
  onBack: () => void;
}

function renderFormattedText(text: string): React.ReactNode {
  if (!text) return null;
  const parts = text.split(/\*\*(.*?)\*\*/g);
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <strong key={idx} className="text-[#CBEF9C] font-semibold">
        {part}
      </strong>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

function getGodotNodeColor(type: string): string {
  if (type.includes('Control') || type.includes('Button') || type.includes('Container')) {
    return '#9ED164';
  }
  if (type.includes('2D')) return '#7CC4FA';
  if (type.includes('Spatial') || type.includes('3D')) return '#E06C75';
  return '#8EA0B0';
}

export const LessonView: React.FC<LessonViewProps> = ({
  docName,
  missions,
  roster,
  gradebook,
  labSubmissions,
  lockedStudent,
  isAdmin,
  studentPrecheckEnabled = true,
  onBack,
}) => {
  const [lesson, setLesson] = useState<LessonData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchLessonDoc(docName)
      .then((data) => {
        if (active) {
          setLesson(data);
          setLoading(false);
        }
      })
      .catch((err: Error) => {
        if (active) {
          setError(err.message);
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [docName]);

  const handleCopy = (id: string, code: string) => {
    navigator.clipboard.writeText(code).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    });
  };

  // Resolve matching mission and automatic Lab # / workKey from data.json order
  const missionIdx = useMemo(
    () => missions.findIndex((m) => m.tutorial_url === docName),
    [missions, docName]
  );
  const matchedMission = missionIdx >= 0 ? missions[missionIdx] : null;
  const labsCount = Math.max(1, gradebook.labsCount || 6);

  const workMeta = useMemo(() => {
    if (missionIdx >= 0 && missionIdx < labsCount) {
      return {
        workKey: `lab_${missionIdx + 1}`,
        workLabel: `Лабораторная №${missionIdx + 1}`,
        labIndex: missionIdx,
        missionTitle: matchedMission?.title || docName,
      };
    }
    if (matchedMission?.id === 'm10_custom' || docName.trim() === '10.json') {
      return {
        workKey: 'project_defense',
        workLabel: 'Предзащита проекта',
        labIndex: -1,
        missionTitle: matchedMission?.title || '10. Свой проект',
      };
    }
    if (matchedMission) {
      return {
        workKey: `mission_${matchedMission.id}`,
        workLabel: matchedMission.title,
        labIndex: -1,
        missionTitle: matchedMission.title,
      };
    }
    return {
      workKey: `doc_${docName.replace(/\.json$/i, '')}`,
      workLabel: `Работа (${docName})`,
      labIndex: -1,
      missionTitle: docName,
    };
  }, [missionIdx, labsCount, matchedMission, docName]);

  // Submission state (max 2 students from the same group)
  const [selectedGroup, setSelectedGroup] = useState<string>(
    () => lockedStudent?.group || roster[0]?.name || ''
  );
  const [author1, setAuthor1] = useState<string>(() => lockedStudent?.studentName || '');
  const [author2, setAuthor2] = useState<string>('');
  const [submissionUrl, setSubmissionUrl] = useState<string>('');
  const [archiveFile, setArchiveFile] = useState<File | null>(null);
  const [precheckResult, setPrecheckResult] = useState<LabPrecheckResponse | null>(null);
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);
  const [submitOk, setSubmitOk] = useState<string | null>(null);

  const activeGroup = lockedStudent?.group || selectedGroup;
  const activeAuthor1 = lockedStudent?.studentName || author1;

  useEffect(() => {
    if (lockedStudent) {
      setSelectedGroup(lockedStudent.group);
      setAuthor1(lockedStudent.studentName);
    } else if (!selectedGroup && roster[0]?.name) {
      setSelectedGroup(roster[0].name);
    }
  }, [lockedStudent, roster, selectedGroup]);

  const studentsInGroup = useMemo(() => {
    return roster.find((g) => g.name === activeGroup)?.students || [];
  }, [roster, activeGroup]);

  const existingSubmission = useMemo(() => {
    if (!activeGroup || !activeAuthor1) return null;
    return (
      labSubmissions.find(
        (s) =>
          doesSubmissionIncludeStudent(s, activeGroup, activeAuthor1) &&
          (s.workKey === workMeta.workKey ||
            (matchedMission ? s.missionId === matchedMission.id : false))
      ) || null
    );
  }, [labSubmissions, activeGroup, activeAuthor1, workMeta.workKey, matchedMission]);

  useEffect(() => {
    if (existingSubmission) {
      const rawUrl = existingSubmission.submissionUrl || '';
      setSubmissionUrl(rawUrl.startsWith('archive://') ? '' : rawUrl);
      setNote(existingSubmission.note || '');
      const others = getSubmissionAuthors(existingSubmission).filter(
        (name) => name !== activeAuthor1
      );
      setAuthor2(others[0] || '');
    } else {
      setSubmissionUrl('');
      setNote('');
      setAuthor2('');
    }
    setArchiveFile(null);
    setPrecheckResult(null);
    setSubmitErr(null);
    setSubmitOk(null);
  }, [docName, existingSubmission?.id, activeAuthor1]);

  const currentGrade = useMemo(() => {
    if (!activeGroup || !activeAuthor1) return null;
    const raw = gradebook.records[makeGradebookKey(activeGroup, activeAuthor1)];
    const rec = normalizeStudentRecord(raw, labsCount);
    if (workMeta.labIndex >= 0 && workMeta.labIndex < rec.labs.length) {
      return rec.labs[workMeta.labIndex];
    }
    if (workMeta.workKey === 'project_defense') {
      return rec.projectDefense;
    }
    return null;
  }, [activeGroup, activeAuthor1, gradebook.records, labsCount, workMeta.labIndex, workMeta.workKey]);

  const markMissionStepsCompleted = () => {
    if (!matchedMission || matchedMission.steps.length === 0) return;
    try {
      const raw = localStorage.getItem(STEPS_STORAGE_KEY);
      const map: Record<string, number[]> = raw ? JSON.parse(raw) : {};
      map[matchedMission.id] = matchedMission.steps.map((_, idx) => idx);
      localStorage.setItem(STEPS_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore
    }
  };

  const handleConfirmSubmitWithReview = async (aiReview: LabAiReview | null) => {
    setSubmitErr(null);
    setSubmitOk(null);

    if (!activeGroup || !activeAuthor1) {
      setSubmitErr('Выберите группу и хотя бы одного студента, выполнившего работу.');
      return;
    }

    const urlTrimmed = submissionUrl.trim();
    if (urlTrimmed && !/^https?:\/\/.+/i.test(urlTrimmed)) {
      setSubmitErr('Ссылка должна начинаться с http:// или https://.');
      return;
    }
    if (!urlTrimmed && !archiveFile) {
      setSubmitErr('Укажите ссылку на GitHub / архив или прикрепите .zip-файл проекта.');
      return;
    }

    const effectiveUrl = urlTrimmed || `archive://${archiveFile!.name}`;
    const authors = [activeAuthor1];
    if (author2 && author2 !== activeAuthor1) {
      authors.push(author2);
    }

    setSubmitting(true);
    try {
      await submitLabWork({
        group: activeGroup,
        studentName: activeAuthor1,
        authors,
        missionId: matchedMission?.id,
        workKey: workMeta.workKey,
        workLabel: workMeta.workLabel,
        submissionUrl: effectiveUrl,
        archiveFileName: archiveFile?.name,
        submittedInMmis: false,
        note,
        aiReview,
      });
      markMissionStepsCompleted();
      setPrecheckResult(null);
      setSubmitOk(
        authors.length === 2
          ? `${workMeta.workLabel} отправлена для двоих (${authors.join(' + ')}) и отмечена выполненной на карте!`
          : `${workMeta.workLabel} отправлена на проверку и отмечена выполненной на карте!`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const isTenthEasterEgg = docName.trim() === '10.json';

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#344656] bg-[#161E27] text-xs font-medium text-[#D7E0E8] hover:border-[#9ED164] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Назад к карте миссий</span>
        </button>
        <span className="font-mono text-xs text-[#8EA0B0]">{docName}</span>
      </div>

      {loading && (
        <div className="rounded-xl border border-[#2A3744] bg-[#161E27] p-8 text-center text-sm text-[#8EA0B0]">
          Загрузка методических материалов...
        </div>
      )}

      {error && (
        isTenthEasterEgg ? (
          <div className="rounded-xl border border-[#E06C75]/50 bg-[#1B1215] p-10 text-center space-y-4 shadow-xl">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#2E181D] border border-[#E06C75]/50 flex items-center justify-center text-[#E06C75]">
              <Skull className="w-7 h-7" />
            </div>
            <div className="text-xs font-mono uppercase tracking-widest text-[#E5A454]">
              Миссия 10 · Свободное плавание
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#FFB8BE] tracking-tight">
              Дальше бога нет, выживет сильнейший
            </h1>
            <p className="text-xs text-[#C7A8AD] max-w-md mx-auto leading-relaxed">
              На этом этапе готовых подсказок больше нет — используй весь накопленный опыт в Godot 4, документацию и собственную фантазию.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#E06C75] text-[#1A0D0F] text-xs font-semibold hover:bg-[#EA858D] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Вернуться на карту миссий</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[#E5A454]/40 bg-[#1F1A14] p-8 text-center space-y-3">
            <div className="text-base font-bold text-[#E5A454]">{error}</div>
            <p className="text-xs text-[#C7B49B] max-w-md mx-auto">
              Файл с описанием урока должен находиться по пути <code className="text-[#CBEF9C]">assets/docs/{docName}</code> или быть создан в редакторе миссий преподавателя.
            </p>
          </div>
        )
      )}

      {lesson && (
        <>
          <header className="rounded-xl border border-[#2A3744] bg-[#161E27] p-6 sm:p-8">
            <div className="text-xs font-mono text-[#9ED164] mb-1.5">{lesson.unit}</div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F1F6FA]">{lesson.title}</h1>
          </header>

          <div className="space-y-5">
            {lesson.phases.map((phase) => (
              <section
                key={phase.id}
                className="rounded-xl border border-[#2A3744] bg-[#161E27] p-6 space-y-4"
              >
                <div className="border-b border-[#24303C] pb-3">
                  <div className="text-xs font-mono text-[#E5A454] mb-1">{phase.label}</div>
                  <h2 className="text-lg font-bold text-white">{phase.header}</h2>
                </div>

                <div className="space-y-4">
                  {phase.items.map((item, idx) => {
                    if (item.type === 'text') {
                      return (
                        <p key={idx} className="text-sm text-[#B7C5D3] leading-relaxed">
                          {renderFormattedText(item.val)}
                        </p>
                      );
                    }

                    if (item.type === 'button') {
                      return (
                        <a
                          key={idx}
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#213124] border border-[#5D8247] text-xs font-semibold text-[#CBEF9C] hover:bg-[#293E2D]"
                        >
                          <span>{item.text}</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      );
                    }

                    if (item.type === 'config') {
                      return (
                        <div
                          key={idx}
                          className="rounded-lg border border-[#24303C] bg-[#11171D] divide-y divide-[#1E2833]"
                        >
                          {item.data.map(([k, v], rIdx) => (
                            <div
                              key={rIdx}
                              className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs"
                            >
                              <span className="font-mono text-[#8EA0B0]">{renderFormattedText(k)}</span>
                              <span className="font-mono text-[#E6EDF3]">{renderFormattedText(v)}</span>
                            </div>
                          ))}
                        </div>
                      );
                    }

                    if (item.type === 'tip') {
                      return (
                        <div
                          key={idx}
                          className="p-4 rounded-lg border border-[#5D8247]/60 bg-[#162319] text-xs text-[#D4EBC0] leading-relaxed"
                        >
                          <span className="font-mono font-bold text-[#9ED164] mr-2">Совет:</span>
                          {renderFormattedText(item.val)}
                        </div>
                      );
                    }

                    if (item.type === 'instruction') {
                      return (
                        <div
                          key={idx}
                          className="p-4 rounded-lg border border-[#344656] bg-[#11171D] text-sm text-[#E6EDF3] leading-relaxed"
                        >
                          {renderFormattedText(item.val)}
                        </div>
                      );
                    }

                    if (item.type === 'timer') {
                      return (
                        <div
                          key={idx}
                          className="p-4 rounded-lg border border-[#E5A454]/40 bg-[#1E1912] flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2 text-xs font-mono text-[#E5A454]">
                            <Clock className="w-4 h-4" />
                            <span>Таймер практики: {item.minutes} мин</span>
                          </div>
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => triggerGlobalTimer(item.minutes, item.goals || [])}
                              className="px-3.5 py-2 rounded-md bg-[#E5A454] text-[#1A140C] text-xs font-semibold hover:bg-[#F0B469] cursor-pointer"
                            >
                              Запустить таймер для класса
                            </button>
                          ) : (
                            <span className="text-xs text-[#9FB0C0]">
                              Запускается преподавателем
                            </span>
                          )}
                        </div>
                      );
                    }

                    if (item.type === 'grid') {
                      return (
                        <div key={idx} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {item.items.map((gText, gIdx) => (
                            <div
                              key={gIdx}
                              className="p-3.5 rounded-lg border border-[#24303C] bg-[#11171D] flex items-start gap-3"
                            >
                              <span className="font-mono text-xs font-bold text-[#9ED164] tabular-nums">
                                {String(gIdx + 1).padStart(2, '0')}
                              </span>
                              <p className="text-xs text-[#D7E0E8] leading-relaxed">
                                {renderFormattedText(gText)}
                              </p>
                            </div>
                          ))}
                        </div>
                      );
                    }

                    if (item.type === 'tree') {
                      return (
                        <div
                          key={idx}
                          className="p-4 rounded-lg border border-[#24303C] bg-[#0B0F14] space-y-1.5"
                        >
                          {item.nodes.map((node, nIdx) => (
                            <div
                              key={nIdx}
                              style={{ paddingLeft: `${node.level * 20}px` }}
                              className="flex items-center gap-2.5 py-1 text-xs font-mono"
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-xs shrink-0"
                                style={{ backgroundColor: getGodotNodeColor(node.type) }}
                              />
                              <span className="text-[#F1F6FA] font-semibold">{node.name}</span>
                              <span className="text-[#7C8D9C]">{node.type}</span>
                            </div>
                          ))}
                        </div>
                      );
                    }

                    if (item.type === 'code') {
                      const codeId = `${phase.id}_${idx}`;
                      const trimmed = item.code.trim();
                      return (
                        <div
                          key={idx}
                          className="rounded-lg border border-[#2A3744] bg-[#0A0F14] overflow-hidden"
                        >
                          <div className="px-4 py-2 border-b border-[#222E3A] flex items-center justify-between text-xs font-mono text-[#7C8D9C]">
                            <span>{item.title || 'GDScript'}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(codeId, trimmed)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#344656] bg-[#131A22] text-[#D7E0E8] hover:border-[#9ED164] cursor-pointer"
                            >
                              {copiedId === codeId ? (
                                <>
                                  <Check className="w-3 h-3 text-[#9ED164]" />
                                  <span className="text-[#9ED164]">Скопировано</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Копировать</span>
                                </>
                              )}
                            </button>
                          </div>
                          <pre className="p-4 overflow-x-auto text-[13px] leading-6 font-mono text-[#D0D9E2]">
                            <code>{trimmed}</code>
                          </pre>
                        </div>
                      );
                    }

                    if (item.type === 'image') {
                      return (
                        <figure key={idx} className="space-y-2">
                          <img
                            src={item.url}
                            alt={item.caption || 'Godot скриншот'}
                            referrerPolicy="no-referrer"
                            className="rounded-lg border border-[#2A3744] max-w-full"
                          />
                          {item.caption && (
                            <figcaption className="text-xs text-[#8EA0B0] font-mono">
                              {item.caption}
                            </figcaption>
                          )}
                        </figure>
                      );
                    }

                    return null;
                  })}
                </div>
              </section>
            ))}
          </div>
        </>
      )}

      {/* Universal End-of-Lesson Work Submission Block */}
      {!loading && (
        <section className="rounded-xl border border-[#4A683B] bg-gradient-to-br from-[#17231A] to-[#151D25] p-6 sm:p-7 space-y-5 shadow-xl">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#293A2E] pb-4">
            <div className="space-y-1">
              <div className="text-xs font-mono text-[#9ED164]">
                Завершение методички · {workMeta.workLabel}
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-white">
                Сдача работы преподавателю
              </h2>
              <p className="text-xs text-[#9FB0C0]">
                Работа автоматически привяжется к «{workMeta.workLabel}» ({workMeta.missionTitle}) и отметится выполненной в карте миссий.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {currentGrade !== null && currentGrade !== undefined ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#4E7A45] bg-[#1D2D21] text-xs font-mono font-bold text-[#CBEF9C]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Оценка: {formatGradeValue(currentGrade)}</span>
                </span>
              ) : existingSubmission?.status === 'pending' ? (
                <span className="px-3 py-1.5 rounded-md border border-[#E5A454]/50 bg-[#251E15] text-xs font-mono text-[#F3D3A7]">
                  На проверке
                </span>
              ) : existingSubmission?.status === 'returned' ? (
                <span className="px-3 py-1.5 rounded-md border border-[#7D3A42] bg-[#2D181B] text-xs font-mono text-[#FFB8BE]">
                  На доработке
                </span>
              ) : null}
            </div>
          </div>

          {existingSubmission?.status === 'returned' && existingSubmission.teacherComment && (
            <div className="p-3.5 rounded-lg border border-[#7D3A42] bg-[#2D181B] text-xs text-[#FFB8BE]">
              <strong className="text-white">Замечание преподавателя: </strong>
              {existingSubmission.teacherComment}
            </div>
          )}

          {existingSubmission?.aiReview && !precheckResult && (
            <div className="space-y-1.5">
              <div className="text-xs font-mono text-[#9ED164]">
                Сохранённый отчёт автопроверки по сданной работе:
              </div>
              <LabAiReviewCard review={existingSubmission.aiReview} compact />
            </div>
          )}

          <div className="space-y-4">
            {/* Group & Authors (up to 2) */}
            <div className="p-4 rounded-lg border border-[#2A3744] bg-[#11171D] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Users className="w-4 h-4 text-[#9ED164]" />
                  <span>Кто выполнил работу (максимум 2 человека)</span>
                </div>
                <span className="text-[11px] font-mono text-[#8EA0B0]">
                  Оценка ставится обоим участникам
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {lockedStudent ? (
                  <div>
                    <label className="block text-[11px] font-mono text-[#8EA0B0] mb-1">
                      Автор 1 (вы)
                    </label>
                    <div className="px-3 py-2 rounded-md border border-[#344656] bg-[#161E27] text-xs font-medium text-[#CBEF9C]">
                      {lockedStudent.studentName} · {lockedStudent.group}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-mono text-[#8EA0B0] mb-1">
                        Группа
                      </label>
                      <select
                        value={selectedGroup}
                        onChange={(e) => {
                          setSelectedGroup(e.target.value);
                          setAuthor1('');
                          setAuthor2('');
                        }}
                        className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                      >
                        {roster.map((g) => (
                          <option key={g.id} value={g.name}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-[#8EA0B0] mb-1">
                        Автор 1
                      </label>
                      <select
                        value={author1}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setAuthor1(nextVal);
                          if (author2 === nextVal) setAuthor2('');
                        }}
                        className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164]"
                      >
                        <option value="">Выберите студента...</option>
                        {studentsInGroup.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-mono text-[#8EA0B0] mb-1">
                    Автор 2 (напарник из группы — необязательно)
                  </label>
                  <select
                    value={author2}
                    disabled={!activeGroup || !activeAuthor1}
                    onChange={(e) => setAuthor2(e.target.value)}
                    className="w-full bg-[#0F141A] border border-[#344656] rounded-md px-3 py-2 text-xs text-white focus:outline-none focus:border-[#9ED164] disabled:opacity-45"
                  >
                    <option value="">Только я (1 человек)</option>
                    {studentsInGroup
                      .filter((st) => st !== activeAuthor1)
                      .map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Link to GitHub / Archive */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-mono text-[#8EA0B0] mb-1.5">
                  Ссылка на публичный GitHub или прямой .zip-архив (необязательно, если прикрепите .zip ниже)
                </label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-[#6C7E8E] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={submissionUrl}
                    onChange={(e) => {
                      setSubmissionUrl(e.target.value);
                      setPrecheckResult(null);
                    }}
                    placeholder="https://github.com/username/project"
                    className="w-full bg-[#0F141A] border border-[#344656] rounded-lg pl-10 pr-3.5 py-2.5 text-sm text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                  />
                </div>
                {existingSubmission?.archiveFileName && (
                  <div className="mt-1.5 text-[11px] font-mono text-[#7CC4FA]">
                    Ранее отправлен архив: {existingSubmission.archiveFileName}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-mono text-[#8EA0B0] mb-1.5">
                  Комментарий к работе (необязательно)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Например: добавили свои спрайты или что нужно учесть при запуске"
                  className="w-full bg-[#0F141A] border border-[#344656] rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-[#6C7E8E] focus:outline-none focus:border-[#9ED164]"
                />
              </div>
            </div>

            <LabPrecheckPanel
              workKey={workMeta.workKey}
              workLabel={workMeta.workLabel}
              submissionUrl={submissionUrl}
              archiveFile={archiveFile}
              onArchiveFileChange={setArchiveFile}
              precheckResult={precheckResult}
              onPrecheckResult={setPrecheckResult}
              onConfirmSubmitWithReview={handleConfirmSubmitWithReview}
              submitting={submitting}
              canSelectAuthors={Boolean(activeGroup && activeAuthor1)}
              isPresentationWork={workMeta.workKey === 'project_defense'}
              allowDirectSubmit={!studentPrecheckEnabled}
            />

            {submitErr && (
              <div className="p-3 rounded-lg border border-[#E06C75]/50 bg-[#2D181B] text-xs text-[#FFB8BE]">
                {submitErr}
              </div>
            )}

            {submitOk && (
              <div className="p-3 rounded-lg border border-[#5D8247] bg-[#213124] text-xs text-[#CBEF9C]">
                {submitOk}
              </div>
            )}

            {existingSubmission && (
              <div className="text-xs text-[#9FB0C0]">
                Отправлено для:{' '}
                <strong className="text-white">
                  {getSubmissionAuthors(existingSubmission).join(' + ')}
                </strong>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
