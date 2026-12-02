import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  formatCompactDigestForAi,
  getRubricForWorkKey,
  GodotProjectDigest,
  inspectSubmissionUrl,
  inspectZipBuffer,
} from './server/godotInspector.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MAX_ARCHIVE_BYTES = 20 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 100;

export interface LabPrecheckReport {
  ok: true;
  rejected: false;
  cached: boolean;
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

const reportCache = new Map<string, LabPrecheckReport>();

function setCachedReport(key: string, report: LabPrecheckReport) {
  if (reportCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = reportCache.keys().next().value;
    if (firstKey) reportCache.delete(firstKey);
  }
  reportCache.set(key, report);
}

const PRECHECK_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    preliminaryGrade: {
      type: Type.INTEGER,
      description: 'Предварительная оценка по 5-балльной шкале (строго от 2 до 5)',
    },
    aiLikelihoodPercent: {
      type: Type.INTEGER,
      description:
        'Вероятность того, что проект почти целиком сгенерирован ИИ (Cursor/ChatGPT/Claude), 0..100',
    },
    aiVerdict: {
      type: Type.STRING,
      enum: ['independent', 'assisted', 'likely_ai'],
      description:
        'independent (0-39%: самостоятельная работа), assisted (40-69%: допустимая помощь ИИ), likely_ai (70-100%: проект почти полностью сгенерирован ИИ)',
    },
    aiSignals: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Конкретные признаки авторства или полной ИИ-генерации в коде и сценах',
    },
    errors: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        'Конкретные ошибки, недочёты, недостающие узлы/сигналы или проблемы по ТЗ лабораторной',
    },
    strengths: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Что уже реализовано хорошо и соответствует требованиям',
    },
    sceneSummary: {
      type: Type.STRING,
      description: 'Краткий разбор структуры сцен (.tscn), узлов и связки со скриптами',
    },
    recommendation: {
      type: Type.STRING,
      enum: ['submit', 'rework'],
      description: 'submit — можно сдавать так; rework — лучше доделать перед сдачей',
    },
    summary: {
      type: Type.STRING,
      description: 'Итоговый 2-3 предложения для студента и преподавателя',
    },
  },
  required: [
    'preliminaryGrade',
    'aiLikelihoodPercent',
    'aiVerdict',
    'aiSignals',
    'errors',
    'strengths',
    'sceneSummary',
    'recommendation',
    'summary',
  ],
};

function clampGrade(val: unknown): 2 | 3 | 4 | 5 {
  const n = Math.round(Number(val));
  if (n >= 5) return 5;
  if (n === 4) return 4;
  if (n === 3) return 3;
  return 2;
}

function clampPercent(val: unknown): number {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

function sanitizeStringArray(arr: unknown, maxItems = 8): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .slice(0, maxItems);
}

async function analyzeDigestWithGemini(params: {
  digest: GodotProjectDigest;
  workKey: string;
  workLabel: string;
}): Promise<LabPrecheckReport> {
  const { digest, workKey, workLabel } = params;
  const rubric = getRubricForWorkKey(workKey, workLabel);
  const compactPrompt = formatCompactDigestForAi(digest, rubric);
  const cacheKey = `${workKey}::${digest.contentHash}`;

  const cached = reportCache.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      cached: true,
      checkedAtMs: Date.now(),
    };
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Серверный ключ GEMINI_API_KEY не задан. Добавьте GEMINI_API_KEY в Settings → Secrets в AI Studio для запуска ИИ-проверки.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const systemInstruction = [
    'Ты — строгий, но справедливый преподаватель курса «Мобильная разработка на Godot 4» (GDScript).',
    'Твоя задача по компактному дайджесту сцен (.tscn) и скриптов (.gd) студента:',
    '1) Оценить полноту выполнения задания строго по требованиям выбранной лабораторной (от 2 до 5).',
    '2) Найти реальные ошибки в логике GDScript, отсутствующие узлы/сигналы в сценах, заглушки или несоответствие теме.',
    '3) Определить, писал ли студент проект сам (допустима точечная помощь ИИ, но архитектура и сцены живые), ИЛИ проект сгенерирован ИИ-агентом почти полностью (как Cursor/ChatGPT/Claude): обилие типовых англоязычных докстрингов на каждую мелкую функцию, шаблонный boilerplate с defensive-проверками на ровном месте, README от ИИ, 1 коммит с сотнями строк идеального шаблонного кода, или сцены не соответствуют коду.',
    'Отвечай строго на русском языке, кратко и предметно, ссылаясь на конкретные имена файлов, сцен и методов из дайджеста.',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: compactPrompt,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: PRECHECK_SCHEMA,
      maxOutputTokens: 1200,
    },
  });

  const rawText = response.text;
  if (!rawText) {
    throw new Error('ИИ-сервис вернул пустой ответ. Повторите попытку.');
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error('Не удалось разобрать структурированный ответ от ИИ.');
  }

  const aiPct = clampPercent(parsed.aiLikelihoodPercent);
  const verdictRaw = String(parsed.aiVerdict || '');
  const aiVerdict: 'independent' | 'assisted' | 'likely_ai' =
    verdictRaw === 'likely_ai' || aiPct >= 70
      ? 'likely_ai'
      : verdictRaw === 'assisted' || aiPct >= 40
        ? 'assisted'
        : 'independent';

  const preliminaryGrade = clampGrade(parsed.preliminaryGrade);
  const recommendation: 'submit' | 'rework' =
    parsed.recommendation === 'rework' || preliminaryGrade <= 2 || aiVerdict === 'likely_ai'
      ? 'rework'
      : 'submit';

  const report: LabPrecheckReport = {
    ok: true,
    rejected: false,
    cached: false,
    checkedAtMs: Date.now(),
    workKey,
    workLabel,
    sourceType: digest.sourceType,
    sourceLabel: digest.sourceLabel,
    projectName: digest.projectName,
    tscnCount: digest.tscnCount,
    gdCount: digest.gdCount,
    assetCount: digest.assetCount,
    commitCount: digest.commitCount,
    heuristicAiScore: digest.heuristicAiScore,
    heuristicFlags: digest.heuristicFlags,
    scenesSummaryShort: digest.scenes.map(
      (s) => `${s.path} (${s.nodeCount} узл.)`
    ),
    preliminaryGrade,
    aiLikelihoodPercent: aiPct,
    aiVerdict,
    aiSignals: sanitizeStringArray(parsed.aiSignals, 6),
    errors: sanitizeStringArray(parsed.errors, 8),
    strengths: sanitizeStringArray(parsed.strengths, 6),
    sceneSummary: String(parsed.sceneSummary || '').trim() || 'Сцены проверены.',
    recommendation,
    summary: String(parsed.summary || '').trim() || 'Предварительная проверка завершена.',
  };

  setCachedReport(cacheKey, report);
  return report;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '30mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.post('/api/lab-precheck', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      if (!body || typeof body !== 'object') {
        res.status(400).json({
          ok: false,
          rejected: true,
          code: 'INVALID_INPUT',
          message: 'Некорректное тело запроса.',
        });
        return;
      }

      const workKey = typeof body.workKey === 'string' ? body.workKey.trim().slice(0, 80) : 'lab_1';
      const workLabel =
        typeof body.workLabel === 'string' && body.workLabel.trim()
          ? body.workLabel.trim().slice(0, 120)
          : workKey;
      const submissionUrl =
        typeof body.submissionUrl === 'string' ? body.submissionUrl.trim().slice(0, 500) : '';
      const archiveBase64 =
        typeof body.archiveBase64 === 'string' ? body.archiveBase64.trim() : '';
      const archiveFileName =
        typeof body.archiveFileName === 'string' && body.archiveFileName.trim()
          ? path.basename(body.archiveFileName.trim()).slice(0, 160)
          : 'project.zip';

      if (!archiveBase64 && !submissionUrl) {
        res.status(400).json({
          ok: false,
          rejected: true,
          code: 'INVALID_INPUT',
          message: 'Укажите ссылку на GitHub / .zip или прикрепите .zip-архив проекта.',
        });
        return;
      }

      let stage1;
      if (archiveBase64) {
        const cleanedBase64 = archiveBase64.replace(/^data:[^;]+;base64,/, '');
        const approxBytes = Math.floor((cleanedBase64.length * 3) / 4);
        if (approxBytes > MAX_ARCHIVE_BYTES) {
          res.status(200).json({
            ok: false,
            rejected: true,
            code: 'ARCHIVE_ERROR',
            message: 'Размер загруженного архива превышает 20 МБ.',
            details:
              'Удалите скрытую папку .godot внутри проекта перед упаковкой в .zip — она занимает десятки мегабайт кэша.',
          });
          return;
        }
        const buffer = Buffer.from(cleanedBase64, 'base64');
        stage1 = await inspectZipBuffer({
          buffer,
          fileName: archiveFileName,
          workKey,
        });
      } else {
        stage1 = await inspectSubmissionUrl({
          submissionUrl,
          workKey,
        });
      }

      if (!stage1.ok) {
        res.status(200).json(stage1);
        return;
      }

      const report = await analyzeDigestWithGemini({
        digest: stage1.digest,
        workKey,
        workLabel,
      });

      res.status(200).json(report);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка при проверке проекта.';
      const status = msg.includes('GEMINI_API_KEY') ? 503 : 500;
      res.status(status).json({
        ok: false,
        rejected: false,
        error: msg,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
