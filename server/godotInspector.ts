import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import JSZip from 'jszip';

export interface SceneDigest {
  path: string;
  nodeCount: number;
  nodes: string[];
  signals: string[];
  scriptsAttached: string[];
}

export interface ScriptDigest {
  path: string;
  lines: number;
  content: string;
}

export interface GodotProjectDigest {
  sourceType: 'github' | 'zip' | 'zip_url';
  sourceLabel: string;
  projectRoot: string;
  projectName: string;
  mainScene: string;
  inputActions: string[];
  totalFiles: number;
  tscnCount: number;
  gdCount: number;
  assetCount: number;
  addonsDetected: string[];
  commitCount: number | null;
  commitAuthors: string[];
  scenes: SceneDigest[];
  scripts: ScriptDigest[];
  heuristicFlags: string[];
  heuristicAiScore: number;
  contentHash: string;
}

export interface PrecheckRejection {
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

export interface LabRubric {
  title: string;
  expectedFeatures: string[];
}

const LAB_RUBRICS: Record<string, LabRubric> = {
  lab_1: {
    title: 'Лабораторная №1 · Интерфейс (UI)',
    expectedFeatures: [
      'UI-сцена на базе Control / CanvasLayer с контейнерами (VBoxContainer, HBoxContainer, MarginContainer, CenterContainer и т.п.)',
      'Интерактивные элементы управления (Button, TextureButton, Label, LineEdit или аналог) и тема/стилизация',
      'Обработка нажатий / ввода пользователя через сигналы и переход между сценами или обновление интерфейса',
    ],
  },
  lab_2: {
    title: 'Лабораторная №2 · Персонаж и предметы',
    expectedFeatures: [
      'Сцена уровня с персонажем (CharacterBody2D / RigidBody2D) и коллизиями (CollisionShape2D / TileMap)',
      'Управление персонажем через Input / Input Map и физическое перемещение (move_and_slide)',
      'Анимация (AnimatedSprite2D / AnimationPlayer) и подбираемые предметы или препятствия (Area2D + сигнал body_entered)',
    ],
  },
  lab_3: {
    title: 'Лабораторная №3 · Инвентарь и ресурсы',
    expectedFeatures: [
      'Пользовательские ресурсы (Resource / class_name / .tres) для описания предметов',
      'Сцена и логика инвентаря (слоты, сетка GridContainer, отображение количества/иконок)',
      'Подбор предметов со сцены или использование кастомных сигналов (signal)',
    ],
  },
  lab_4: {
    title: 'Лабораторная №4 · Мобильный кликер',
    expectedFeatures: [
      'Основной цикл кликера (кнопка/область клика, начисление очков/валюты, отображение в UI)',
      'Улучшения / состояния игры / таймер или пассивный доход и стилизация (Theme / Tween)',
      'Локальное сохранение прогресса (ConfigFile или FileAccess в user://)',
    ],
  },
  lab_5: {
    title: 'Лабораторная №5 · Сетевая игра',
    expectedFeatures: [
      'Сетевой транспорт Godot 4 (ENetMultiplayerPeer / WebSocketMultiplayerPeer / multiplayer)',
      'Логика создания хоста и подключения клиента (create_server / create_client)',
      'Синхронизация игроков или объектов (@rpc, MultiplayerSpawner, MultiplayerSynchronizer)',
    ],
  },
  lab_6: {
    title: 'Лабораторная №6 · 3D-головоломка (Кубик Рубика / 3D)',
    expectedFeatures: [
      '3D-сцена (Node3D, MeshInstance3D, Camera3D, освещение DirectionalLight3D / WorldEnvironment)',
      'Настройка материалов или текстур (StandardMaterial3D) и пространственных трансформаций/вращения в скрипте',
      'Совмещение 3D-сцены и 2D/UI-интерфейса (CanvasLayer / Control) на одном экране',
    ],
  },
  project_defense: {
    title: 'Предзащита собственного проекта (1 семестр)',
    expectedFeatures: [
      'Собственный прототип проекта в Godot 4 (главная сцена и минимум 1–2 рабочие сцены)',
      'Базовый интерфейс и стартовая механика / управление, написанные самостоятельно',
    ],
  },
};

export function getRubricForWorkKey(workKey: string, workLabel?: string): LabRubric {
  if (LAB_RUBRICS[workKey]) return LAB_RUBRICS[workKey];
  return {
    title: workLabel || `Практическая работа (${workKey})`,
    expectedFeatures: [
      'Рабочий проект Godot 4 с файлом project.godot',
      'Наличие сцен (.tscn) с корректной иерархией узлов и подключённых скриптов (.gd)',
      'Реализованная интерактивная игровая логика без заглушек',
    ],
  };
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80')) {
    return true;
  }
  if (lower.startsWith('::ffff:')) {
    return isPrivateOrLocalIp(lower.slice(7));
  }
  return false;
}

export async function assertSafePublicHttpsUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('INVALID_URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('INVALID_URL');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    net.isIP(host) !== 0
  ) {
    throw new Error('BLOCKED_HOST');
  }
  try {
    const resolved = await dns.lookup(host, { all: true });
    if (resolved.length === 0) throw new Error('BLOCKED_HOST');
    for (const r of resolved) {
      if (isPrivateOrLocalIp(r.address)) {
        throw new Error('BLOCKED_HOST');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message === 'BLOCKED_HOST') throw err;
    throw new Error('DNS_FAILED');
  }
  return parsed;
}

function parseGitHubRepoUrl(url: URL): { owner: string; repo: string; branch?: string } | null {
  const host = url.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') return null;
  const segments = url.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length < 2) return null;
  const owner = segments[0];
  let repo = segments[1].replace(/\.git$/i, '');
  if (!owner || !repo) return null;
  let branch: string | undefined;
  if (segments[2] === 'tree' && segments[3]) {
    branch = segments[3];
  }
  return { owner, repo, branch };
}

function isCloudDriveHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h.includes('disk.yandex') ||
    h.includes('yadi.sk') ||
    h.includes('drive.google.com') ||
    h.includes('docs.google.com') ||
    h.includes('cloud.mail.ru') ||
    h.includes('dropbox.com') ||
    h.includes('mega.nz')
  );
}

const IGNORED_PATH_PARTS = ['.godot/', '.import/', 'addons/', 'node_modules/', '.git/'];
const ASSET_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.svg', '.wav', '.ogg', '.mp3', '.ttf', '.otf', '.glb', '.gltf', '.obj'];

function shouldIgnoreFilePath(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.endsWith('/')) return true;
  if (norm.startsWith('__MACOSX/')) return true;
  return false;
}

function isAddonPath(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/').toLowerCase();
  return norm.includes('/addons/') || norm.startsWith('addons/');
}

function isBuildCachePath(filePath: string): boolean {
  const norm = filePath.replace(/\\/g, '/').toLowerCase();
  return norm.includes('/.godot/') || norm.startsWith('.godot/') || norm.includes('/.import/') || norm.startsWith('.import/') || norm.includes('/.git/') || norm.startsWith('.git/');
}

function parseProjectGodot(text: string): {
  projectName: string;
  mainScene: string;
  inputActions: string[];
} {
  let section = '';
  let projectName = '';
  let mainScene = '';
  const inputActions: string[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;
    const secMatch = line.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      section = secMatch[1];
      continue;
    }
    if (section === 'application') {
      const nameMatch = line.match(/^config\/name\s*=\s*"([^"]*)"/);
      if (nameMatch) projectName = nameMatch[1];
      const sceneMatch = line.match(/^run\/main_scene\s*=\s*"([^"]*)"/);
      if (sceneMatch) mainScene = sceneMatch[1];
    } else if (section === 'input') {
      const actMatch = line.match(/^([A-Za-z0-9_.\-]+)\s*=/);
      if (actMatch && !inputActions.includes(actMatch[1])) {
        inputActions.push(actMatch[1]);
      }
    }
  }

  return {
    projectName: projectName || 'Без названия',
    mainScene: mainScene || 'Не задана',
    inputActions: inputActions.slice(0, 20),
  };
}

function parseTscnScene(filePath: string, text: string): SceneDigest {
  const nodes: string[] = [];
  const signals: string[] = [];
  const scriptsAttached: string[] = [];
  const extScripts = new Map<string, string>();

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('[ext_resource')) {
      const pathMatch = line.match(/path="([^"]+)"/);
      const idMatch = line.match(/\bid="?([^"\s\]]+)"?/);
      if (pathMatch && idMatch && pathMatch[1].endsWith('.gd')) {
        extScripts.set(idMatch[1], pathMatch[1]);
      }
    } else if (line.startsWith('[node ')) {
      const nameM = line.match(/name="([^"]+)"/);
      const typeM = line.match(/type="([^"]+)"/);
      const parentM = line.match(/parent="([^"]+)"/);
      const nodeName = nameM?.[1] || 'Node';
      const nodeType = typeM?.[1] || 'SceneInstance';
      const parentStr = parentM ? (parentM[1] === '.' ? 'root' : parentM[1]) : 'ROOT';
      if (nodes.length < 35) {
        nodes.push(`${nodeName}:${nodeType}(@${parentStr})`);
      }
    } else if (line.startsWith('script = ExtResource(')) {
      const idM = line.match(/ExtResource\(\s*"?([^"\)]+)"?\s*\)/);
      if (idM && extScripts.has(idM[1])) {
        const sc = extScripts.get(idM[1])!;
        if (!scriptsAttached.includes(sc)) scriptsAttached.push(sc);
      }
    } else if (line.startsWith('[connection ')) {
      const sigM = line.match(/signal="([^"]+)"/);
      const fromM = line.match(/from="([^"]+)"/);
      const methodM = line.match(/method="([^"]+)"/);
      if (sigM && methodM && signals.length < 20) {
        signals.push(`${fromM?.[1] || '.'}.${sigM[1]} -> ${methodM[1]}`);
      }
    }
  }

  return {
    path: filePath,
    nodeCount: nodes.length,
    nodes,
    signals,
    scriptsAttached,
  };
}

function computeAiHeuristics(params: {
  scripts: ScriptDigest[];
  scenes: SceneDigest[];
  workKey: string;
  commitCount: number | null;
  commitAuthors: string[];
}): { flags: string[]; score: number } {
  const { scripts, scenes, workKey, commitCount } = params;
  const flags: string[] = [];
  let score = 0;

  if (scripts.length === 0) {
    return { flags: ['В проекте не найдено собственных .gd скриптов'], score: 0 };
  }

  const allCode = scripts.map((s) => s.content).join('\n');
  const lines = allCode.split(/\r?\n/);
  const totalLines = lines.length;

  // 1. Docstring / JSDoc-like LLM comment spam (## Args:, ## Returns:, # ===...===)
  const docComments = lines.filter((l) => /^\s*##\s+\S+/.test(l)).length;
  const bannerDividers = lines.filter((l) => /^\s*#\s*[=\-*]{6,}/.test(l)).length;
  const llmTodos = lines.filter((l) =>
    /#\s*(TODO|Add your|Customize|Implement|Replace with|Adjust as needed|Note:|Args:|Returns:|Ensure that)/i.test(l)
  ).length;
  const emojiComments = lines.filter((l) =>
    /^\s*#.*[\u{1F300}-\u{1FAFF}]/u.test(l)
  ).length;

  // Count English explanatory comments vs Russian comments
  const englishCommentLines = lines.filter((l) => {
    const m = l.match(/^\s*#\s+([A-Za-z][A-Za-z0-9 ,.;:'"()\-_/]{14,})$/);
    return Boolean(m);
  }).length;
  const russianCommentLines = lines.filter((l) => /^\s*#.*[А-Яа-яЁё]/.test(l)).length;

  if (docComments >= 8 || (totalLines > 40 && docComments / totalLines > 0.12)) {
    score += 22;
    flags.push(`Много формальных doc-комментариев «##» (${docComments} строк), характерных для Cursor/LLM`);
  }
  if (bannerDividers >= 4) {
    score += 18;
    flags.push(`Частые декоративные разделители «# ====» / «# ----» (${bannerDividers} раз)`);
  }
  if (llmTodos >= 2) {
    score += 20;
    flags.push(`Обнаружены шаблонные LLM-заготовки комментариев (${llmTodos} совпадений: TODO / Adjust / Implement)`);
  }
  if (emojiComments >= 2) {
    score += 12;
    flags.push(`Эмодзи в комментариях кода (${emojiComments} строк) — частый маркер ИИ-генерации`);
  }
  if (englishCommentLines >= 8 && russianCommentLines === 0) {
    score += 22;
    flags.push(`Все развёрнутые комментарии написаны по-английски (${englishCommentLines} строк, русских комментариев нет)`);
  }

  // 2. Over-engineering check disproportionate to early labs
  const advancedPatterns = [
    /class\s+\w+State\b/,
    /push_error\(["']/,
    /assert\s*\(/,
    /@export_group\(/,
    /Callable\(/,
  ].filter((re) => re.test(allCode)).length;

  if ((workKey === 'lab_1' || workKey === 'lab_2' || workKey === 'lab_4') && advancedPatterns >= 3 && totalLines > 220) {
    score += 20;
    flags.push(`Избыточная архитектура для базовой лабораторной (${totalLines} строк кода, сложные шаблоны вместо базовых узлов курса)`);
  }

  // 3. Disconnected scripts (code exists, but no scene attaches them!)
  const attachedBaseNames = new Set(
    scenes.flatMap((s) => s.scriptsAttached.map((p) => p.split('/').pop() || p))
  );
  const unattachedScripts = scripts.filter(
    (s) => !attachedBaseNames.has(s.path.split('/').pop() || s.path) && !s.content.includes('class_name ')
  );
  if (scripts.length >= 2 && unattachedScripts.length === scripts.length && scenes.length > 0) {
    score += 18;
    flags.push('Скрипты .gd есть в папке, но ни один не прикреплён к узлам в сценах .tscn (признак вставки сгенерированного кода без сборки сцен)');
  }

  // 4. GitHub single-commit dump check
  if (commitCount !== null && commitCount === 1 && totalLines > 150) {
    score += 12;
    flags.push(`Весь проект (${totalLines} строк) залит на GitHub одним коммитом без истории разработки`);
  }

  return {
    flags,
    score: Math.min(98, Math.max(0, score)),
  };
}

function buildDigestFromVirtualFiles(params: {
  sourceType: GodotProjectDigest['sourceType'];
  sourceLabel: string;
  files: Map<string, string>;
  assetFiles: string[];
  addons: Set<string>;
  totalRawFiles: number;
  commitCount: number | null;
  commitAuthors: string[];
  workKey: string;
}): GodotProjectDigest | PrecheckRejection {
  const { files, assetFiles, addons, totalRawFiles, sourceType, sourceLabel, commitCount, commitAuthors, workKey } = params;

  const projectGodotEntry = Array.from(files.entries())
    .filter(([p]) => p.toLowerCase().endsWith('/project.godot') || p.toLowerCase() === 'project.godot')
    .sort((a, b) => a[0].length - b[0].length)[0];

  const tscnEntries = Array.from(files.entries()).filter(([p]) => p.toLowerCase().endsWith('.tscn'));
  const gdEntries = Array.from(files.entries()).filter(([p]) => p.toLowerCase().endsWith('.gd'));

  if (!projectGodotEntry && tscnEntries.length === 0 && gdEntries.length === 0) {
    return {
      ok: false,
      rejected: true,
      code: 'NOT_GODOT_PROJECT',
      message: 'Внутри ссылки или архива не найден проект Godot (нет project.godot, сцен .tscn и скриптов .gd).',
      details: 'Возможно, прикреплён пустой репозиторий, папка со скриншотами, собранный APK/EXE без исходников или архив неверной папки. Прикрепите корень проекта Godot с файлами project.godot, .tscn и .gd.',
    };
  }

  if (!projectGodotEntry) {
    return {
      ok: false,
      rejected: true,
      code: 'NOT_GODOT_PROJECT',
      message: 'В проекте отсутствует обязательный файл project.godot.',
      details: 'Пожалуйста, перепакуйте именно папку проекта Godot 4 целиком (включая project.godot, сцены .tscn и скрипты .gd) в формат .zip или залейте полный проект на GitHub.',
    };
  }

  if (tscnEntries.length === 0 && gdEntries.length === 0) {
    return {
      ok: false,
      rejected: true,
      code: 'EMPTY_PROJECT',
      message: 'Проект пустой: есть только project.godot, но нет ни одной сцены (.tscn) и ни одного скрипта (.gd).',
      details: 'Создайте сцены и скрипты согласно заданию, сохраните их в папке проекта и прикрепите проект заново.',
    };
  }

  const projectRoot = projectGodotEntry[0].includes('/')
    ? projectGodotEntry[0].slice(0, projectGodotEntry[0].lastIndexOf('/') + 1)
    : '';

  const parsedProj = parseProjectGodot(projectGodotEntry[1]);

  const scenes: SceneDigest[] = tscnEntries
    .slice(0, 14)
    .map(([p, content]) => parseTscnScene(p, content));

  // Prioritize meaningful scripts (non-tiny, up to 14 files, max 6500 chars total)
  const sortedScripts = gdEntries
    .map(([p, content]) => ({
      path: p,
      lines: content.split(/\r?\n/).length,
      content: content.trim(),
    }))
    .sort((a, b) => b.lines - a.lines);

  const selectedScripts: ScriptDigest[] = [];
  let charBudget = 6500;
  for (const sc of sortedScripts.slice(0, 14)) {
    if (charBudget <= 120) break;
    const clipped = sc.content.length > charBudget ? `${sc.content.slice(0, charBudget)}\n# ... [обрезано]` : sc.content;
    selectedScripts.push({ path: sc.path, lines: sc.lines, content: clipped });
    charBudget -= clipped.length;
  }

  const heuristics = computeAiHeuristics({
    scripts: sortedScripts,
    scenes,
    workKey,
    commitCount,
    commitAuthors,
  });

  const hashInput = JSON.stringify({
    workKey,
    proj: projectGodotEntry[1].slice(0, 800),
    scenes: scenes.map((s) => `${s.path}:${s.nodes.join(',')}:${s.signals.join(',')}`),
    scripts: selectedScripts.map((s) => `${s.path}:${s.content}`),
  });
  const contentHash = crypto.createHash('sha256').update(hashInput).digest('hex');

  return {
    sourceType,
    sourceLabel,
    projectRoot: projectRoot || '/',
    projectName: parsedProj.projectName,
    mainScene: parsedProj.mainScene,
    inputActions: parsedProj.inputActions,
    totalFiles: totalRawFiles,
    tscnCount: tscnEntries.length,
    gdCount: gdEntries.length,
    assetCount: assetFiles.length,
    addonsDetected: Array.from(addons).slice(0, 10),
    commitCount,
    commitAuthors,
    scenes,
    scripts: selectedScripts,
    heuristicFlags: heuristics.flags,
    heuristicAiScore: heuristics.score,
    contentHash,
  };
}

export async function inspectZipBuffer(params: {
  buffer: Buffer;
  fileName: string;
  workKey: string;
}): Promise<GodotProjectDigest | PrecheckRejection> {
  const { buffer, fileName, workKey } = params;
  if (buffer.length < 22) {
    return {
      ok: false,
      rejected: true,
      code: 'ARCHIVE_ERROR',
      message: `Файл «${fileName}» повреждён или пуст.`,
      details: 'Упакуйте папку проекта Godot 4 в корректный .zip архив и загрузите снова.',
    };
  }
  // Check RAR magic bytes ("Rar!") so students get clear guidance
  if (buffer.subarray(0, 4).toString('ascii') === 'Rar!') {
    return {
      ok: false,
      rejected: true,
      code: 'ARCHIVE_ERROR',
      message: 'Формат .rar не поддерживается для автоматической проверки.',
      details: 'Пожалуйста, перепакуйте проект в обычный .zip архив (в Windows: ПКМ по папке → Сжать в ZIP-файл) и прикрепите заново.',
    };
  }
  // Check PK zip signature
  if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    return {
      ok: false,
      rejected: true,
      code: 'ARCHIVE_ERROR',
      message: `Файл «${fileName}» не является корректным .zip архивом.`,
      details: 'Используйте стандартный .zip архив с исходниками проекта Godot 4.',
    };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    return {
      ok: false,
      rejected: true,
      code: 'ARCHIVE_ERROR',
      message: `Не удалось распаковать архив «${fileName}».`,
      details: 'Проверьте целостность .zip архива и попробуйте загрузить его снова.',
    };
  }

  const files = new Map<string, string>();
  const assetFiles: string[] = [];
  const addons = new Set<string>();
  let totalRawFiles = 0;

  const entries = Object.values(zip.files);
  for (const entry of entries) {
    if (entry.dir || shouldIgnoreFilePath(entry.name)) continue;
    totalRawFiles += 1;
    const norm = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (isBuildCachePath(norm)) continue;
    if (isAddonPath(norm)) {
      const addonPart = norm.split(/addons\//i)[1]?.split('/')[0];
      if (addonPart) addons.add(addonPart);
      continue;
    }
    const lower = norm.toLowerCase();
    if (ASSET_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      assetFiles.push(norm);
      continue;
    }
    if (lower.endsWith('project.godot') || lower.endsWith('.tscn') || lower.endsWith('.gd') || lower.endsWith('.tres')) {
      try {
        const text = await entry.async('string');
        files.set(norm, text.slice(0, 120_000));
      } catch {
        // skip unreadable text
      }
    }
  }

  return buildDigestFromVirtualFiles({
    sourceType: 'zip',
    sourceLabel: fileName,
    files,
    assetFiles,
    addons,
    totalRawFiles,
    commitCount: null,
    commitAuthors: [],
    workKey,
  });
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 9000): Promise<{ ok: boolean; status: number; data?: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'MobileGodot-Portal-Inspector',
      },
    });
    if (!res.ok) {
      return { ok: false, status: res.status };
    }
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTextWithTimeout(url: string, timeoutMs = 8000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'MobileGodot-Portal-Inspector' },
    });
    if (!res.ok) return null;
    const text = await res.text();
    return text.slice(0, 120_000);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function inspectSubmissionUrl(params: {
  submissionUrl: string;
  workKey: string;
}): Promise<GodotProjectDigest | PrecheckRejection> {
  const raw = params.submissionUrl.trim();
  let url: URL;
  try {
    url = await assertSafePublicHttpsUrl(raw);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg === 'BLOCKED_HOST') {
      return {
        ok: false,
        rejected: true,
        code: 'INVALID_INPUT',
        message: 'Указан локальный или внутренний адрес, недоступный для проверки.',
        details: 'Укажите публичный репозиторий GitHub или прикрепите .zip-архив проекта.',
      };
    }
    return {
      ok: false,
      rejected: true,
      code: 'INVALID_INPUT',
      message: 'Некорректная ссылка на проект.',
      details: 'Ссылка должна вести на публичный репозиторий GitHub или прикрепите .zip-архив прямо в форму.',
    };
  }

  // Handle GitHub repository URLs
  const gh = parseGitHubRepoUrl(url);
  if (gh) {
    const repoApiUrl = `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}`;
    const repoRes = await fetchJsonWithTimeout<{ default_branch?: string; private?: boolean }>(repoApiUrl);
    if (!repoRes.ok || !repoRes.data) {
      return {
        ok: false,
        rejected: true,
        code: 'REPO_NOT_FOUND',
        message:
          repoRes.status === 404
            ? `Репозиторий GitHub «${gh.owner}/${gh.repo}» не найден или он приватный.`
            : `Не удалось загрузить репозиторий «${gh.owner}/${gh.repo}» (код ${repoRes.status || 'сети'}).`,
        details: 'Откройте доступ к репозиторию (Public), проверьте ссылку или загрузите .zip-архив проекта прямо в эту форму.',
      };
    }

    const branch = gh.branch || repoRes.data.default_branch || 'main';
    const treeUrl = `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`;
    const treeRes = await fetchJsonWithTimeout<{
      tree?: Array<{ path: string; type: string; size?: number }>;
    }>(treeUrl);

    if (!treeRes.ok || !treeRes.data?.tree) {
      return {
        ok: false,
        rejected: true,
        code: 'EMPTY_PROJECT',
        message: `В репозитории «${gh.owner}/${gh.repo}» (ветка ${branch}) не найдено файлов проекта.`,
        details: 'Убедитесь, что код залит (git push) в эту ветку, либо прикрепите .zip-архив.',
      };
    }

    // Fetch up to 10 recent commits for collaboration/AI signals
    let commitCount: number | null = null;
    const commitAuthors: string[] = [];
    const commitsRes = await fetchJsonWithTimeout<
      Array<{ commit?: { author?: { name?: string } } }>
    >(`https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/commits?per_page=15`);
    if (commitsRes.ok && Array.isArray(commitsRes.data)) {
      commitCount = commitsRes.data.length;
      for (const c of commitsRes.data) {
        const name = c.commit?.author?.name?.trim();
        if (name && !commitAuthors.includes(name)) commitAuthors.push(name);
      }
    }

    const files = new Map<string, string>();
    const assetFiles: string[] = [];
    const addons = new Set<string>();
    const blobs = treeRes.data.tree.filter((t) => t.type === 'blob');

    const toFetch: string[] = [];
    for (const item of blobs) {
      const p = item.path;
      if (isBuildCachePath(p)) continue;
      if (isAddonPath(p)) {
        const addonPart = p.split(/addons\//i)[1]?.split('/')[0];
        if (addonPart) addons.add(addonPart);
        continue;
      }
      const lower = p.toLowerCase();
      if (ASSET_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
        assetFiles.push(p);
        continue;
      }
      if (
        lower.endsWith('project.godot') ||
        lower.endsWith('.tscn') ||
        lower.endsWith('.gd') ||
        lower.endsWith('.tres')
      ) {
        toFetch.push(p);
      }
    }

    // Prioritize project.godot, then .tscn, then .gd (cap at 30 raw HTTP fetches for speed)
    const prioritized = toFetch
      .sort((a, b) => {
        const rank = (s: string) =>
          s.toLowerCase().endsWith('project.godot')
            ? 0
            : s.toLowerCase().endsWith('.tscn')
              ? 1
              : s.toLowerCase().endsWith('.gd')
                ? 2
                : 3;
        return rank(a) - rank(b);
      })
      .slice(0, 30);

    await Promise.all(
      prioritized.map(async (relPath) => {
        const encodedPath = relPath
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/${encodeURIComponent(branch)}/${encodedPath}`;
        const text = await fetchTextWithTimeout(rawUrl);
        if (text !== null) {
          files.set(relPath, text);
        }
      })
    );

    return buildDigestFromVirtualFiles({
      sourceType: 'github',
      sourceLabel: `${gh.owner}/${gh.repo}@${branch}`,
      files,
      assetFiles,
      addons,
      totalRawFiles: blobs.length,
      commitCount,
      commitAuthors,
      workKey: params.workKey,
    });
  }

  // Handle Cloud Drive links cleanly
  if (isCloudDriveHost(url.hostname)) {
    return {
      ok: false,
      rejected: true,
      code: 'UNSUPPORTED_CLOUD_LINK',
      message: 'Ссылки на облачные диски (Яндекс.Диск / Google Drive / Mail.ru) не отдают код напрямую для проверки сцен и скриптов.',
      details: 'Загрузите .zip-архив вашего проекта прямо в поле «Файл проекта (.zip)» ниже (можно дополнительно оставить ссылку на облако в поле выше) или укажите публичный GitHub-репозиторий.',
    };
  }

  // Try direct .zip URL if it explicitly points to a .zip archive
  if (url.pathname.toLowerCase().endsWith('.zip')) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const res = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { 'User-Agent': 'MobileGodot-Portal-Inspector' },
      });
      if (!res.ok) {
        return {
          ok: false,
          rejected: true,
          code: 'ARCHIVE_ERROR',
          message: `Не удалось скачать .zip по ссылке (код ${res.status}).`,
          details: 'Проверьте доступ к файлу или загрузите .zip-архив с компьютера прямо в форму.',
        };
      }
      const arrBuf = await res.arrayBuffer();
      if (arrBuf.byteLength > 25 * 1024 * 1024) {
        return {
          ok: false,
          rejected: true,
          code: 'ARCHIVE_ERROR',
          message: 'Архив по ссылке превышает лимит 25 МБ.',
          details: 'Удалите скрытую папку .godot из архива перед сжатием — без кэша проект Godot весит в разы меньше.',
        };
      }
      const fileName = url.pathname.split('/').pop() || 'project.zip';
      return inspectZipBuffer({
        buffer: Buffer.from(arrBuf),
        fileName,
        workKey: params.workKey,
      });
    } catch {
      return {
        ok: false,
        rejected: true,
        code: 'ARCHIVE_ERROR',
        message: 'Не удалось загрузить .zip-архив по указанной ссылке.',
        details: 'Загрузите .zip-файл напрямую с вашего устройства в поле ниже.',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    rejected: true,
    code: 'UNSUPPORTED_CLOUD_LINK',
    message: 'По этой ссылке невозможно прочитать сцены и код Godot-проекта.',
    details: 'Прикрепите публичную ссылку на GitHub-репозиторий ИЛИ загрузите .zip-архив проекта прямо в форму ниже.',
  };
}

export function formatCompactDigestForAi(digest: GodotProjectDigest, rubric: LabRubric): string {
  const scenesText =
    digest.scenes.length === 0
      ? 'Сцены (.tscn) не найдены'
      : digest.scenes
          .map(
            (s) =>
              `- ${s.path} (узлов: ${s.nodeCount}): [${s.nodes.slice(0, 18).join(', ')}] | Скрипты: [${s.scriptsAttached.join(', ') || 'нет'}] | Сигналы: [${s.signals.slice(0, 8).join('; ') || 'нет'}]`
          )
          .join('\n');

  const scriptsText =
    digest.scripts.length === 0
      ? 'Скрипты (.gd) не найдены'
      : digest.scripts
          .map((s) => `=== ${s.path} (${s.lines} стр.) ===\n${s.content}`)
          .join('\n\n');

  return [
    `ЗАДАНИЕ: ${rubric.title}`,
    `ТРЕБОВАНИЯ К РАБОТЕ:\n${rubric.expectedFeatures.map((f, i) => `${i + 1}. ${f}`).join('\n')}`,
    '',
    `ПРОЕКТ: ${digest.projectName} | Главная сцена: ${digest.mainScene} | InputMap: [${digest.inputActions.join(', ') || 'стандартный'}]`,
    `СТАТИСТИКА: сцен .tscn = ${digest.tscnCount}, скриптов .gd = ${digest.gdCount}, ассетов = ${digest.assetCount}, addons = [${digest.addonsDetected.join(', ') || 'нет'}]${digest.commitCount !== null ? `, коммитов GitHub = ${digest.commitCount}` : ''}`,
    digest.heuristicFlags.length > 0
      ? `СТАТИЧЕСКИЕ ПРИЗНАКИ (эвристика, ${digest.heuristicAiScore}%):\n${digest.heuristicFlags.map((f) => `- ${f}`).join('\n')}`
      : 'СТАТИЧЕСКИЕ ПРИЗНАКИ ИИ-ГЕНЕРАЦИИ: явных машинных шаблонов статикой не выявлено.',
    '',
    `СТРУКТУРА СЦЕН:\n${scenesText}`,
    '',
    `КОД СКРИПТОВ (.gd):\n${scriptsText}`,
  ].join('\n');
}
