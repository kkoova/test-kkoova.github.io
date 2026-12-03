import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import express from 'express';
import crypto from 'node:crypto';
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
const FIREBASE_PROJECT_ID = process.env.VITE_FIREBASE_PROJECT_ID?.trim() || 'it-course-lele';

type AiProviderType = 'gemini' | 'gigachat' | 'openai_compat' | 'static_only';
type AiCompatPreset = 'groq' | 'openrouter' | 'deepseek' | 'yandex';
type GigaChatScope = 'GIGACHAT_API_PERS' | 'GIGACHAT_API_B2B' | 'GIGACHAT_API_CORP';

interface ServerAiSettings {
  provider: AiProviderType;
  gigachatScope: GigaChatScope;
  gigachatModel: string;
  compatPreset: AiCompatPreset;
  compatModel: string;
  studentPrecheckEnabled: boolean;
  aiThresholdPercent: number;
  customTeacherCriteria: string;
}

const DEFAULT_SERVER_AI_SETTINGS: ServerAiSettings = {
  provider: 'gemini',
  gigachatScope: 'GIGACHAT_API_PERS',
  gigachatModel: 'GigaChat',
  compatPreset: 'groq',
  compatModel: 'llama-3.3-70b-versatile',
  studentPrecheckEnabled: true,
  aiThresholdPercent: 70,
  customTeacherCriteria: '',
};

const OPENAI_COMPAT_ENDPOINTS: Record<AiCompatPreset, string> = {
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
  yandex: 'https://llm.api.cloud.yandex.net/v1/chat/completions',
};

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

let gigachatTokenCache: { token: string; scope: string; expiresAtMs: number } | null = null;

function normalizeServerAiSettings(raw: unknown): ServerAiSettings {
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

  const thresholdNum = Number(obj.aiThresholdPercent);
  const aiThresholdPercent = Number.isFinite(thresholdNum)
    ? Math.max(30, Math.min(95, Math.round(thresholdNum)))
    : DEFAULT_SERVER_AI_SETTINGS.aiThresholdPercent;

  return {
    provider,
    gigachatScope,
    gigachatModel:
      typeof obj.gigachatModel === 'string' && obj.gigachatModel.trim()
        ? obj.gigachatModel.trim().slice(0, 80)
        : DEFAULT_SERVER_AI_SETTINGS.gigachatModel,
    compatPreset,
    compatModel:
      typeof obj.compatModel === 'string' && obj.compatModel.trim()
        ? obj.compatModel.trim().slice(0, 120)
        : DEFAULT_SERVER_AI_SETTINGS.compatModel,
    studentPrecheckEnabled:
      typeof obj.studentPrecheckEnabled === 'boolean' ? obj.studentPrecheckEnabled : true,
    aiThresholdPercent,
    customTeacherCriteria:
      typeof obj.customTeacherCriteria === 'string'
        ? obj.customTeacherCriteria.trim().slice(0, 600)
        : '',
  };
}

async function fetchAuthoritativeAiSettings(): Promise<ServerAiSettings> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIREBASE_PROJECT_ID
    )}/databases/(default)/documents/godot_test_config/ai_settings`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return DEFAULT_SERVER_AI_SETTINGS;
    const docData = (await res.json()) as {
      fields?: { configJson?: { stringValue?: string } };
    };
    const rawJson = docData?.fields?.configJson?.stringValue;
    if (!rawJson) return DEFAULT_SERVER_AI_SETTINGS;
    return normalizeServerAiSettings(JSON.parse(rawJson));
  } catch {
    return DEFAULT_SERVER_AI_SETTINGS;
  } finally {
    clearTimeout(timer);
  }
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
        'independent (самостоятельная работа), assisted (допустимая помощь ИИ), likely_ai (проект почти полностью сгенерирован ИИ)',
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
      description: 'Итоговый вывод 2-3 предложения для студента и преподавателя',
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

function extractJsonObject(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('ИИ вернул ответ не в формате JSON.');
  }
}

function buildSystemInstruction(settings: ServerAiSettings): string {
  const lines = [
    'Ты — строгий, но справедливый преподаватель курса «Мобильная разработка на Godot 4» (GDScript).',
    'Твоя задача по компактному дайджесту сцен (.tscn) и скриптов (.gd) студента:',
    '1) Оценить полноту выполнения задания строго по требованиям выбранной лабораторной (от 2 до 5).',
    '2) Найти реальные ошибки в логике GDScript, отсутствующие узлы/сигналы в сценах, заглушки или несоответствие теме.',
    '3) Определить, писал ли студент проект сам (допустима точечная помощь ИИ, но архитектура и сцены живые), ИЛИ проект сгенерирован ИИ-агентом почти полностью (как Cursor/ChatGPT/Claude): обилие типовых англоязычных докстрингов на каждую мелкую функцию, шаблонный boilerplate с defensive-проверками на ровном месте, README от ИИ, 1 коммит с сотнями строк идеального шаблонного кода, или сцены не соответствуют коду.',
    'Отвечай строго на русском языке, кратко и предметно, ссылаясь на конкретные имена файлов, сцен и методов из дайджеста.',
  ];
  if (settings.customTeacherCriteria) {
    lines.push(`Дополнительный критерий преподавателя: ${settings.customTeacherCriteria}`);
  }
  return lines.join('\n');
}

function buildReportFromParsed(params: {
  parsed: Record<string, unknown>;
  digest: GodotProjectDigest;
  workKey: string;
  workLabel: string;
  settings: ServerAiSettings;
}): LabPrecheckReport {
  const { parsed, digest, workKey, workLabel, settings } = params;
  const aiPct = clampPercent(parsed.aiLikelihoodPercent);
  const verdictRaw = String(parsed.aiVerdict || '');
  const aiVerdict: 'independent' | 'assisted' | 'likely_ai' =
    verdictRaw === 'likely_ai' || aiPct >= settings.aiThresholdPercent
      ? 'likely_ai'
      : verdictRaw === 'assisted' || aiPct >= Math.max(25, settings.aiThresholdPercent - 30)
        ? 'assisted'
        : 'independent';

  const preliminaryGrade = clampGrade(parsed.preliminaryGrade);
  const recommendation: 'submit' | 'rework' =
    parsed.recommendation === 'rework' || preliminaryGrade <= 2 || aiVerdict === 'likely_ai'
      ? 'rework'
      : 'submit';

  return {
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
    scenesSummaryShort: digest.scenes.map((s) => `${s.path} (${s.nodeCount} узл.)`),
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
}

async function runGeminiInspection(params: {
  compactPrompt: string;
  systemInstruction: string;
}): Promise<Record<string, unknown>> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Не задан секретный ключ GEMINI_API_KEY в Settings → Secrets. Задайте его или переключите способ подключения в админке.'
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

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: params.compactPrompt,
    config: {
      systemInstruction: params.systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: PRECHECK_SCHEMA,
      maxOutputTokens: 1200,
    },
  });

  if (!response.text) {
    throw new Error('Gemini API вернул пустой ответ. Повторите попытку.');
  }
  return extractJsonObject(response.text);
}

async function getGigaChatAccessToken(scope: GigaChatScope): Promise<string> {
  const authKey = process.env.GIGACHAT_AUTH_KEY?.trim();
  if (!authKey) {
    throw new Error(
      'Не задан секретный ключ GIGACHAT_AUTH_KEY в Settings → Secrets. Добавьте Authorization Key Сбера в Secrets или выберите другой способ в админке.'
    );
  }

  if (
    gigachatTokenCache &&
    gigachatTokenCache.scope === scope &&
    Date.now() < gigachatTokenCache.expiresAtMs - 60_000
  ) {
    return gigachatTokenCache.token;
  }

  const basicHeader = authKey.toLowerCase().startsWith('basic ') ? authKey : `Basic ${authKey}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch('https://ngw.devices.sberbank.ru:9443/api/v2/oauth', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        RqUID: crypto.randomUUID(),
        Authorization: basicHeader,
      },
      body: `scope=${encodeURIComponent(scope)}`,
    });

    if (!res.ok) {
      throw new Error(`Ошибка авторизации GigaChat (HTTP ${res.status}). Проверьте GIGACHAT_AUTH_KEY и выбранный Scope.`);
    }

    const data = (await res.json()) as { access_token?: string; expires_at?: number };
    if (!data.access_token) {
      throw new Error('GigaChat не вернул токен доступа.');
    }

    gigachatTokenCache = {
      token: data.access_token,
      scope,
      expiresAtMs:
        typeof data.expires_at === 'number' && data.expires_at > Date.now()
          ? data.expires_at
          : Date.now() + 25 * 60_000,
    };
    return data.access_token;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('certificate') || msg.toLowerCase().includes('unable to verify')) {
      throw new Error(
        'Сертификат Сбера не найден в системном хранилище (Russian Trusted Root CA). Установите сертификат в NODE_EXTRA_CA_CERTS либо переключите провайдера на Gemini / OpenRouter / локальную проверку.'
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function runGigaChatInspection(params: {
  compactPrompt: string;
  systemInstruction: string;
  settings: ServerAiSettings;
}): Promise<Record<string, unknown>> {
  const token = await getGigaChatAccessToken(params.settings.gigachatScope);
  const jsonPrompt = `${params.compactPrompt}\n\nВерни ТОЛЬКО валидный JSON без markdown с полями: preliminaryGrade (целое 2..5), aiLikelihoodPercent (целое 0..100), aiVerdict ("independent"|"assisted"|"likely_ai"), aiSignals (массив строк), errors (массив строк), strengths (массив строк), sceneSummary (строка), recommendation ("submit"|"rework"), summary (строка).`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch('https://gigachat.devices.sberbank.ru/api/v1/chat/completions', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        model: params.settings.gigachatModel || 'GigaChat',
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: jsonPrompt },
        ],
        max_tokens: 1200,
      }),
    });

    if (!res.ok) {
      throw new Error(`Ошибка GigaChat API (HTTP ${res.status}).`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('GigaChat вернул пустой ответ.');
    }
    return extractJsonObject(content);
  } finally {
    clearTimeout(timer);
  }
}

async function runOpenAiCompatInspection(params: {
  compactPrompt: string;
  systemInstruction: string;
  settings: ServerAiSettings;
}): Promise<Record<string, unknown>> {
  const apiKey = process.env.AI_COMPAT_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'Не задан секретный ключ AI_COMPAT_API_KEY в Settings → Secrets для выбранного OpenAI-совместимого провайдера.'
    );
  }

  const endpoint = OPENAI_COMPAT_ENDPOINTS[params.settings.compatPreset];
  if (!endpoint) {
    throw new Error('Выбран неподдерживаемый OpenAI-совместимый провайдер.');
  }

  const jsonPrompt = `${params.compactPrompt}\n\nВерни ТОЛЬКО валидный JSON без markdown с полями: preliminaryGrade (целое 2..5), aiLikelihoodPercent (целое 0..100), aiVerdict ("independent"|"assisted"|"likely_ai"), aiSignals (массив строк), errors (массив строк), strengths (массив строк), sceneSummary (строка), recommendation ("submit"|"rework"), summary (строка).`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: params.settings.compatModel || 'llama-3.3-70b-versatile',
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: jsonPrompt },
        ],
        max_tokens: 1200,
      }),
    });

    if (!res.ok) {
      throw new Error(`Ошибка провайдера ${params.settings.compatPreset} (HTTP ${res.status}).`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error(`Провайдер ${params.settings.compatPreset} вернул пустой ответ.`);
    }
    return extractJsonObject(content);
  } finally {
    clearTimeout(timer);
  }
}

function buildStaticOnlyReport(params: {
  digest: GodotProjectDigest;
  workKey: string;
  workLabel: string;
  settings: ServerAiSettings;
}): LabPrecheckReport {
  const { digest, workKey, workLabel, settings } = params;
  const corpus = [
    digest.scenes.map((s) => `${s.nodes.join(' ')} ${s.signals.join(' ')}`).join(' '),
    digest.scripts.map((s) => s.content).join('\n'),
  ]
    .join('\n')
    .toLowerCase();

  const labChecks: Record<string, { label: string; tokens: string[] }[]> = {
    lab_1: [
      { label: 'UI-узлы (Control/Container/CanvasLayer)', tokens: ['control', 'container', 'canvaslayer', 'panel'] },
      { label: 'Элементы взаимодействия (Button/Label/LineEdit)', tokens: ['button', 'label', 'lineedit'] },
      { label: 'Обработка нажатий / смена сцены', tokens: ['pressed', 'change_scene', 'connect'] },
    ],
    lab_2: [
      { label: 'Персонаж и физика (CharacterBody2D/move_and_slide)', tokens: ['characterbody2d', 'move_and_slide'] },
      { label: 'Коллизии / предметы (CollisionShape2D/Area2D)', tokens: ['collisionshape2d', 'area2d', 'body_entered'] },
      { label: 'Анимация или управление вводом', tokens: ['animatedsprite2d', 'animationplayer', 'input.'] },
    ],
    lab_3: [
      { label: 'Ресурсы (Resource/class_name)', tokens: ['resource', 'class_name'] },
      { label: 'Инвентарь (GridContainer/слоты)', tokens: ['gridcontainer', 'inventory', 'slot'] },
      { label: 'Сигналы подбора/обновления', tokens: ['signal ', 'emit('] },
    ],
    lab_4: [
      { label: 'Логика кликера и интерфейс', tokens: ['button', 'pressed', 'label'] },
      { label: 'Эффекты или таймер (Tween/Timer)', tokens: ['create_tween', 'tween', 'timer'] },
      { label: 'Сохранение прогресса (ConfigFile/FileAccess/user://)', tokens: ['configfile', 'fileaccess', 'user://'] },
    ],
    lab_5: [
      { label: 'Сетевой транспорт (ENetMultiplayerPeer/WebSocket)', tokens: ['enetmultiplayerpeer', 'websocketmultiplayerpeer', 'multiplayer'] },
      { label: 'Хост / клиент (create_server/create_client)', tokens: ['create_server', 'create_client'] },
      { label: 'Синхронизация (@rpc/MultiplayerSpawner)', tokens: ['@rpc', 'multiplayerspawner', 'multiplayersynchronizer'] },
    ],
    lab_6: [
      { label: '3D-сцена (Node3D/Camera3D/MeshInstance3D)', tokens: ['node3d', 'camera3d', 'meshinstance3d'] },
      { label: '3D-физика (CharacterBody3D/Area3D/RigidBody3D)', tokens: ['characterbody3d', 'area3d', 'rigidbody3d', 'collisionshape3d'] },
      { label: 'Логика головоломки/триггеров', tokens: ['body_entered', 'rotate', 'transform', 'position'] },
    ],
  };

  const checks = labChecks[workKey] || [
    { label: 'Сцены (.tscn)', tokens: ['[node'] },
    { label: 'Логика в скриптах (.gd)', tokens: ['func ', 'extends '] },
  ];

  const strengths: string[] = [];
  const errors: string[] = [];
  let matched = 0;

  if (digest.tscnCount > 0) {
    strengths.push(`Найдено сцен: ${digest.tscnCount}, скриптов: ${digest.gdCount}.`);
  } else {
    errors.push('В проекте не найдены сцены (.tscn).');
  }

  for (const chk of checks) {
    if (chk.tokens.some((tok) => corpus.includes(tok))) {
      matched += 1;
      strengths.push(`Присутствует: ${chk.label}`);
    } else {
      errors.push(`Не обнаружено признаков: ${chk.label}`);
    }
  }

  if (digest.scripts.every((s) => s.lines < 5) && digest.gdCount > 0) {
    errors.push('Скрипты .gd содержат менее 5 строк — возможно, оставлены пустые шаблоны.');
  }

  const ratio = checks.length > 0 ? matched / checks.length : 1;
  const preliminaryGrade: 2 | 3 | 4 | 5 =
    digest.tscnCount === 0 || ratio < 0.34 ? 2 : ratio < 0.67 ? 3 : ratio < 1 ? 4 : 5;

  const aiPct = digest.heuristicAiScore;
  const aiVerdict: 'independent' | 'assisted' | 'likely_ai' =
    aiPct >= settings.aiThresholdPercent
      ? 'likely_ai'
      : aiPct >= Math.max(25, settings.aiThresholdPercent - 30)
        ? 'assisted'
        : 'independent';

  const recommendation: 'submit' | 'rework' =
    preliminaryGrade <= 2 || aiVerdict === 'likely_ai' ? 'rework' : 'submit';

  return {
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
    scenesSummaryShort: digest.scenes.map((s) => `${s.path} (${s.nodeCount} узл.)`),
    preliminaryGrade,
    aiLikelihoodPercent: aiPct,
    aiVerdict,
    aiSignals:
      digest.heuristicFlags.length > 0
        ? digest.heuristicFlags
        : ['Проверка выполнена локальным анализатором без ИИ-ключа.'],
    errors,
    strengths,
    sceneSummary:
      digest.scenes.length > 0
        ? `Сцены (${digest.scenes.length}): ${digest.scenes
            .slice(0, 4)
            .map((s) => `${s.path} [${s.nodeCount} узл.]`)
            .join(', ')}`
        : 'Сцены отсутствуют.',
    recommendation,
    summary: `Выполнена локальная структурная проверка (без ИИ): совпадение с требованиями ${matched}/${checks.length}.`,
  };
}

async function analyzeDigest(params: {
  digest: GodotProjectDigest;
  workKey: string;
  workLabel: string;
  settings: ServerAiSettings;
}): Promise<LabPrecheckReport> {
  const { digest, workKey, workLabel, settings } = params;
  const modelKey =
    settings.provider === 'gemini'
      ? 'gemini-4-hydrogen'
      : settings.provider === 'gigachat'
        ? `${settings.gigachatScope}:${settings.gigachatModel}`
        : settings.provider === 'openai_compat'
          ? `${settings.compatPreset}:${settings.compatModel}`
          : 'static_only';
  const criteriaHash = crypto
    .createHash('sha1')
    .update(`${settings.aiThresholdPercent}:${settings.customTeacherCriteria}`)
    .digest('hex')
    .slice(0, 8);
  const cacheKey = `${workKey}::${settings.provider}::${modelKey}::${criteriaHash}::${digest.contentHash}`;

  const cached = reportCache.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      cached: true,
      checkedAtMs: Date.now(),
    };
  }

  let report: LabPrecheckReport;
  if (settings.provider === 'static_only') {
    report = buildStaticOnlyReport({ digest, workKey, workLabel, settings });
  } else {
    const rubric = getRubricForWorkKey(workKey, workLabel);
    const compactPrompt = formatCompactDigestForAi(digest, rubric);
    const systemInstruction = buildSystemInstruction(settings);

    const parsed =
      settings.provider === 'gigachat'
        ? await runGigaChatInspection({ compactPrompt, systemInstruction, settings })
        : settings.provider === 'openai_compat'
          ? await runOpenAiCompatInspection({ compactPrompt, systemInstruction, settings })
          : await runGeminiInspection({ compactPrompt, systemInstruction });

    report = buildReportFromParsed({ parsed, digest, workKey, workLabel, settings });
  }

  setCachedReport(cacheKey, report);
  return report;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '30mb' }));

  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    const keys = {
      gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
      gigachat: Boolean(process.env.GIGACHAT_AUTH_KEY?.trim()),
      openaiCompat: Boolean(process.env.AI_COMPAT_API_KEY?.trim()),
    };
    res.json({
      ok: true,
      aiConfigured: keys.gemini || keys.gigachat || keys.openaiCompat,
      keys,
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

      const settings = await fetchAuthoritativeAiSettings();
      const report = await analyzeDigest({
        digest: stage1.digest,
        workKey,
        workLabel,
        settings,
      });

      res.status(200).json(report);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка при проверке проекта.';
      const status =
        msg.includes('GEMINI_API_KEY') ||
        msg.includes('GIGACHAT_AUTH_KEY') ||
        msg.includes('AI_COMPAT_API_KEY')
          ? 503
          : 500;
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
