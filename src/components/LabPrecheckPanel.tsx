import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileArchive,
  Layers,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  LabAiReview,
  LabPrecheckResponse,
  runLabPrecheck,
} from '../services/courseService';

interface LabAiReviewCardProps {
  review: LabAiReview;
  compact?: boolean;
}

export const LabAiReviewCard: React.FC<LabAiReviewCardProps> = ({
  review,
  compact = false,
}) => {
  const [expanded, setExpanded] = useState(!compact);

  const verdictMeta =
    review.aiVerdict === 'likely_ai'
      ? {
          label: 'Высокий риск полной ИИ-генерации',
          badgeClass: 'bg-[#2D181B] border-[#7D3A42] text-[#FFB8BE]',
        }
      : review.aiVerdict === 'assisted'
        ? {
            label: 'Допустимая помощь ИИ',
            badgeClass: 'bg-[#251E15] border-[#78572D] text-[#F3D3A7]',
          }
        : {
            label: 'Похоже на самостоятельную работу',
            badgeClass: 'bg-[#1D2D21] border-[#4E7A45] text-[#CBEF9C]',
          };

  const gradeClass =
    review.preliminaryGrade >= 5
      ? 'bg-[#1D2D21] border-[#4E7A45] text-[#CBEF9C]'
      : review.preliminaryGrade === 4
        ? 'bg-[#172634] border-[#396187] text-[#9ED3FF]'
        : review.preliminaryGrade === 3
          ? 'bg-[#261E14] border-[#78572D] text-[#F3D3A7]'
          : 'bg-[#2D181B] border-[#7D3A42] text-[#FFB8BE]';

  return (
    <div className="rounded-lg border border-[#2D3C4A] bg-[#0F151B] p-3.5 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-mono font-bold tabular-nums ${gradeClass}`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Примерная оценка: {review.preliminaryGrade}</span>
          </span>

          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border font-mono tabular-nums ${verdictMeta.badgeClass}`}
          >
            <Bot className="w-3.5 h-3.5" />
            <span>
              ИИ: {review.aiLikelihoodPercent}% · {verdictMeta.label}
            </span>
          </span>

          <span className="px-2 py-1 rounded border border-[#26323F] bg-[#141B22] font-mono text-[#9FB0C0] tabular-nums">
            Сцен: {review.tscnCount} · Скриптов: {review.gdCount}
            {review.commitCount !== null ? ` · Коммитов: ${review.commitCount}` : ''}
          </span>
        </div>

        {compact && (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#344656] bg-[#161E27] text-[#CBEF9C] hover:border-[#9ED164] cursor-pointer"
          >
            <span>{expanded ? 'Свернуть разбор' : 'Подробнее'}</span>
            {expanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>

      {expanded && (
        <div className="space-y-3 pt-1 border-t border-[#1F2B36]">
          <p className="text-[#D7E0E8] leading-relaxed">{review.summary}</p>

          <div className="p-2.5 rounded border border-[#24303C] bg-[#121921] space-y-1">
            <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#7CC4FA]">
              <Layers className="w-3.5 h-3.5" />
              <span>Сцены и архитектура ({review.projectName}):</span>
            </div>
            <p className="text-[#B7C5D3] leading-relaxed">{review.sceneSummary}</p>
            {review.scenesSummaryShort.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {review.scenesSummaryShort.slice(0, 8).map((sc, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded bg-[#0C1116] border border-[#25323E] font-mono text-[11px] text-[#9FB0C0]"
                  >
                    {sc}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3 rounded border border-[#4A292E] bg-[#1B1215] space-y-1.5">
              <div className="font-mono font-semibold text-[#FFB8BE]">
                Ошибки и замечания ({review.errors.length})
              </div>
              {review.errors.length === 0 ? (
                <div className="text-[#9FB0C0]">Критичных ошибок по ТЗ не обнаружено.</div>
              ) : (
                <ul className="space-y-1 text-[#F3CFD3] list-disc pl-4">
                  {review.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-3 rounded border border-[#324D3A] bg-[#121C16] space-y-1.5">
              <div className="font-mono font-semibold text-[#9ED164]">
                Сильные стороны ({review.strengths.length})
              </div>
              {review.strengths.length === 0 ? (
                <div className="text-[#9FB0C0]">Требуется доработка базового функционала.</div>
              ) : (
                <ul className="space-y-1 text-[#D4EBC0] list-disc pl-4">
                  {review.strengths.map((st, i) => (
                    <li key={i}>{st}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {(review.aiSignals.length > 0 || review.heuristicFlags.length > 0) && (
            <div className="p-2.5 rounded border border-[#3B3022] bg-[#191510] space-y-1">
              <div className="font-mono text-[11px] text-[#E5A454]">
                Признаки авторства / использования ИИ:
              </div>
              <ul className="space-y-0.5 text-[#EBD7B7] list-disc pl-4">
                {[...review.aiSignals, ...review.heuristicFlags]
                  .slice(0, 6)
                  .map((sig, i) => (
                    <li key={i}>{sig}</li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface LabPrecheckPanelProps {
  workKey: string;
  workLabel: string;
  submissionUrl: string;
  archiveFile: File | null;
  onArchiveFileChange: (file: File | null) => void;
  precheckResult: LabPrecheckResponse | null;
  onPrecheckResult: (res: LabPrecheckResponse | null) => void;
  onConfirmSubmitWithReview: (review: LabAiReview | null) => Promise<void>;
  submitting: boolean;
  canSelectAuthors?: boolean;
  isPresentationWork?: boolean;
  allowDirectSubmit?: boolean;
}

export const LabPrecheckPanel: React.FC<LabPrecheckPanelProps> = ({
  workKey,
  workLabel,
  submissionUrl,
  archiveFile,
  onArchiveFileChange,
  precheckResult,
  onPrecheckResult,
  onConfirmSubmitWithReview,
  submitting,
  canSelectAuthors = true,
  isPresentationWork = false,
  allowDirectSubmit = false,
}) => {
  const [checking, setChecking] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleRunPrecheck = async () => {
    setLocalError(null);
    if (!canSelectAuthors) {
      setLocalError('Сначала выберите группу и студента, выполнившего работу.');
      return;
    }
    if (!archiveFile && !submissionUrl.trim()) {
      setLocalError(
        'Укажите ссылку на публичный GitHub / .zip или прикрепите .zip-архив проекта.'
      );
      return;
    }

    setChecking(true);
    try {
      const res = await runLabPrecheck({
        workKey,
        workLabel,
        submissionUrl,
        archiveFile,
      });
      onPrecheckResult(res);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Не удалось выполнить предварительную проверку.'
      );
    } finally {
      setChecking(false);
    }
  };

  const acceptedReview =
    precheckResult && precheckResult.ok ? (precheckResult as LabAiReview) : null;

  return (
    <div className="space-y-3">
      {/* Zip Archive Upload Field */}
      <div className="p-3.5 rounded-lg border border-[#2A3744] bg-[#10161D] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-medium text-[#D7E0E8]">
            <FileArchive className="w-4 h-4 text-[#7CC4FA]" />
            <span>Или прикрепите .zip-архив проекта напрямую (до 20 МБ, без папки .godot)</span>
          </div>
          {archiveFile && (
            <button
              type="button"
              onClick={() => {
                onArchiveFileChange(null);
                onPrecheckResult(null);
              }}
              className="inline-flex items-center gap-1 text-[11px] text-[#FFB8BE] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Убрать файл</span>
            </button>
          )}
        </div>

        <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-md border border-dashed border-[#344656] bg-[#0B1015] hover:border-[#9ED164] transition-colors cursor-pointer">
          <div className="flex items-center gap-2.5 min-w-0">
            <Upload className="w-4 h-4 text-[#9ED164] shrink-0" />
            <span className="text-xs text-[#CBEF9C] truncate">
              {archiveFile
                ? `${archiveFile.name} (${(archiveFile.size / (1024 * 1024)).toFixed(2)} МБ)`
                : 'Выбрать .zip файл проекта Godot...'}
            </span>
          </div>
          <span className="px-2.5 py-1 rounded bg-[#18222C] border border-[#2C3B4A] text-[11px] font-mono text-[#9FB0C0] shrink-0">
            Обзор
          </span>
          <input
            type="file"
            accept=".zip,.rar,.7z"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] || null;
              onArchiveFileChange(file);
              onPrecheckResult(null);
              setLocalError(null);
            }}
          />
        </label>
      </div>

      {/* Action Bar: Run Precheck */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={checking || submitting}
            onClick={() => void handleRunPrecheck()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#213124] border border-[#5D8247] text-xs font-semibold text-[#CBEF9C] hover:bg-[#2A3F2E] transition-colors cursor-pointer disabled:opacity-50"
          >
            {checking ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#9ED164]" />
            )}
            <span>
              {checking
                ? 'Проверяем сцены и код...'
                : acceptedReview
                  ? 'Проверить проект повторно'
                  : 'Проверить проект перед сдачей'}
            </span>
          </button>

          {(isPresentationWork || allowDirectSubmit) && !acceptedReview && (
            <button
              type="button"
              disabled={checking || submitting}
              onClick={() => void onConfirmSubmitWithReview(null)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#9ED164] text-[#111912] text-xs font-bold hover:bg-[#B4E07F] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {isPresentationWork ? 'Отправить презентацию/ссылку' : 'Сдать работу преподавателю'}
              </span>
            </button>
          )}
        </div>

        <span className="text-[11px] text-[#8EA0B0]">
          Проверка анализирует файлы .tscn и .gd и проверяет соответствие ТЗ
        </span>
      </div>

      {localError && (
        <div className="p-3 rounded-lg border border-[#E06C75]/50 bg-[#2D181B] text-xs text-[#FFB8BE]">
          {localError}
        </div>
      )}

      {/* Rejected Project Banner */}
      {precheckResult && !precheckResult.ok && 'message' in precheckResult && (
        <div className="p-4 rounded-lg border border-[#E06C75]/60 bg-[#261417] space-y-1.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#FFB8BE]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Работа не принята проверкой — прикрепите проект корректно</span>
          </div>
          <p className="text-[#F3D3D6] leading-relaxed">{precheckResult.message}</p>
          {precheckResult.details && (
            <p className="text-[#C7A8AD] leading-relaxed">{precheckResult.details}</p>
          )}
        </div>
      )}

      {/* Technical / Missing Key Error */}
      {precheckResult && !precheckResult.ok && 'error' in precheckResult && (
        <div className="p-3.5 rounded-lg border border-[#E5A454]/50 bg-[#251E15] space-y-2 text-xs text-[#F3D3A7]">
          <div className="font-semibold">ИИ-проверка временно недоступна</div>
          <p>{precheckResult.error}</p>
        </div>
      )}

      {/* Precheck Report + Explicit Student Decision Prompt */}
      {acceptedReview && (
        <div className="rounded-xl border border-[#5D8247] bg-[#111915] p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-mono text-[#9ED164] font-bold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Отчёт предварительной проверки ({acceptedReview.sourceLabel})</span>
            </div>
          </div>

          <LabAiReviewCard review={acceptedReview} />

          <div className="p-3.5 rounded-lg border border-[#344656] bg-[#151E27] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-white">
                {acceptedReview.recommendation === 'rework'
                  ? 'Есть замечания. Отправить работу так или доделать и сдать позже?'
                  : 'Проверка пройдена! Отправить работу с этим отчётом или ещё доделать?'}
              </div>
              <div className="text-[11px] text-[#9FB0C0]">
                Этот отчёт и примерная оценка будут видны и вам, и преподавателю.
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={submitting}
                onClick={() => onPrecheckResult(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#344656] bg-[#10161D] text-xs font-semibold text-[#D7E0E8] hover:border-[#E5A454] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Доделать и сдать позже</span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void onConfirmSubmitWithReview(acceptedReview)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#9ED164] text-[#111912] text-xs font-bold hover:bg-[#B4E07F] transition-colors cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Отправка...' : 'Отправить работу так'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
