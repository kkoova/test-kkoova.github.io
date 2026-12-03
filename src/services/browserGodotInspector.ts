import JSZip from 'jszip';
import type { AiPrecheckSettings, LabPrecheckResponse } from './courseService';

interface SceneDigest {
  path: string;
  nodeCount: number;
  nodes: string[];
  signals: string[];
  scriptsAttached: string[];
}

interface ScriptDigest {
  path: string;
  lines: number;
  content: string;
}

interface BrowserProjectDigest {
  sourceType: 'github' | 'zip' | 'zip_url';
  sourceLabel: string;
  projectName: string;
  mainScene: string;
  inputActions: string[];
  tscnCount: number;
  gdCount: number;
  assetCount: number;
  commitCount: number | null;
  scenes: SceneDigest[];
  scripts: ScriptDigest[];
  heuristicFlags: string[];
  heuristicAiScore: number;
}

const ASSET_EXTENSIONS = [
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.svg',
  '.wav',
  '.ogg',
  '.mp3',
  '.ttf',
  '.otf',
  '.glb',
  '.gltf',
  '.obj',
];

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
  return (
    norm.includes('/.godot/') ||
    norm.startsWith('.godot/') ||
    norm.includes('/.import/') ||
    norm.startsWith('.import/') ||
    norm.includes('/.git/') ||
    norm.startsWith('.git/')
  );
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

function parseGitHubRepoUrl(url: URL): { owner: string; repo: string; branch?: string } | null {
  const host = url.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') return null;
  const segments = url.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length < 2) return null;
  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, '');
  if (!owner || !repo) return null;
  let branch: string | undefined;
  if (segments[2] === 'tree' && segments[3]) {
    branch = segments[3];
  }
  return { owner, repo, branch };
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

  const docComments = lines.filter((l) => /^\s*##\s+\S+/.test(l)).length;
  const bannerDividers = lines.filter((l) => /^\s*#\s*[=\-*]{6,}/.test(l)).length;
  const llmTodos = lines.filter((l) =>
    /#\s*(TODO|Add your|Customize|Implement|Replace with|Adjust as needed|Note:|Args:|Returns:|Ensure that)/i.test(
      l
    )
  ).length;
  const emojiComments = lines.filter((l) => /^\s*#.*[\u{1F300}-\u{1FAFF}]/u.test(l)).length;

  const englishCommentLines = lines.filter((l) =>
    Boolean(l.match(/^\s*#\s+([A-Za-z][A-Za-z0-9 ,.;:'"()\-_/]{14,})$/))
  ).length;
  const russianCommentLines = lines.filter((l) => /^\s*#.*[А-Яа-яЁё]/.test(l)).length;

  if (docComments >= 8 || (totalLines > 40 && docComments / totalLines > 0.12)) {
    score += 22;
    flags.push(
      `Много формальных doc-комментариев «##» (${docComments} строк), характерных для Cursor/LLM`
    );
  }
  if (bannerDividers >= 4) {
    score += 18;
    flags.push(`Частые декоративные разделители «# ====» / «# ----» (${bannerDividers} раз)`);
  }
  if (llmTodos >= 2) {
    score += 20;
    flags.push(
      `Обнаружены шаблонные LLM-заготовки комментариев (${llmTodos} совпадений: TODO / Adjust / Implement)`
    );
  }
  if (emojiComments >= 2) {
    score += 12;
    flags.push(`Эмодзи в комментариях кода (${emojiComments} строк) — частый маркер ИИ-генерации`);
  }
  if (englishCommentLines >= 8 && russianCommentLines === 0) {
    score += 22;
    flags.push(
      `Все развёрнутые комментарии написаны по-английски (${englishCommentLines} строк, русских комментариев нет)`
    );
  }

  const advancedPatterns = [
    /class\s+\w+State\b/,
    /push_error\(["']/,
    /assert\s*\(/,
    /@export_group\(/,
    /Callable\(/,
  ].filter((re) => re.test(allCode)).length;

  if (
    (workKey === 'lab_1' || workKey === 'lab_2' || workKey === 'lab_4') &&
    advancedPatterns >= 3 &&
    totalLines > 220
  ) {
    score += 20;
    flags.push(
      `Избыточная архитектура для базовой лабораторной (${totalLines} строк кода, сложные шаблоны вместо базовых узлов курса)`
    );
  }

  const attachedBaseNames = new Set(
    scenes.flatMap((s) => s.scriptsAttached.map((p) => p.split('/').pop() || p))
  );
  const unattachedScripts = scripts.filter(
    (s) =>
      !attachedBaseNames.has(s.path.split('/').pop() || s.path) &&
      !s.content.includes('class_name ')
  );
  if (scripts.length >= 2 && unattachedScripts.length === scripts.length && scenes.length > 0) {
    score += 18;
    flags.push(
      'Скрипты .gd есть в папке, но ни один не прикреплён к узлам в сценах .tscn (признак вставки сгенерированного кода без сборки сцен)'
    );
  }

  if (commitCount !== null && commitCount === 1 && totalLines > 150) {
    score += 12;
    flags.push(
      `Весь проект (${totalLines} строк) залит на GitHub одним коммитом без истории разработки`
    );
  }

  return {
    flags,
    score: Math.min(98, Math.max(0, score)),
  };
}

function buildDigestFromFiles(params: {
  sourceType: BrowserProjectDigest['sourceType'];
  sourceLabel: string;
  files: Map<string, string>;
  assetCount: number;
  commitCount: number | null;
  workKey: string;
}): BrowserProjectDigest | Extract<LabPrecheckResponse, { rejected: true }> {
  const { files, assetCount, sourceType, sourceLabel, commitCount, workKey } = params;

  const projectGodotEntry = Array.from(files.entries())
    .filter(([p]) => p.toLowerCase().endsWith('/project.godot') || p.toLowerCase() === 'project.godot')
    .sort((a, b) => a[0].length - b[0].length)[0];

  const tscnEntries = Array.from(files.entries()).filter(([p]) =>
    p.toLowerCase().endsWith('.tscn')
  );
  const gdEntries = Array.from(files.entries()).filter(([p]) => p.toLowerCase().endsWith('.gd'));

  if (!projectGodotEntry && tscnEntries.length === 0 && gdEntries.length === 0) {
    return {
      ok: false,
      rejected: true,
      code: 'NOT_GODOT_PROJECT',
      message:
        'Внутри ссылки или архива не найден проект Godot (нет project.godot, сцен .tscn и скриптов .gd).',
      details:
        'Возможно, прикреплён пустой репозиторий, папка со скриншотами, собранный APK/EXE без исходников или архив неверной папки. Прикрепите корень проекта Godot с файлами project.godot, .tscn и .gd.',
    };
  }

  if (!projectGodotEntry) {
    return {
      ok: false,
      rejected: true,
      code: 'NOT_GODOT_PROJECT',
      message: 'В проекте отсутствует обязательный файл project.godot.',
      details:
        'Пожалуйста, перепакуйте именно папку проекта Godot 4 целиком (включая project.godot, сцены .tscn и скрипты .gd) в формат .zip или залейте полный проект на GitHub.',
    };
  }

  if (tscnEntries.length === 0 && gdEntries.length === 0) {
    return {
      ok: false,
      rejected: true,
      code: 'EMPTY_PROJECT',
      message:
        'Проект пустой: есть только project.godot, но нет ни одной сцены (.tscn) и ни одного скрипта (.gd).',
      details:
        'Создайте сцены и скрипты согласно заданию, сохраните их в папке проекта и прикрепите проект заново.',
    };
  }

  const parsedProj = parseProjectGodot(projectGodotEntry[1]);
  const scenes = tscnEntries.slice(0, 14).map(([p, content]) => parseTscnScene(p, content));
  const scripts: ScriptDigest[] = gdEntries
    .map(([p, content]) => ({
      path: p,
      lines: content.split(/\r?\n/).length,
      content: content.trim(),
    }))
    .sort((a, b) => b.lines - a.lines);

  const heuristics = computeAiHeuristics({
    scripts,
    scenes,
    workKey,
    commitCount,
  });

  return {
    sourceType,
    sourceLabel,
    projectName: parsedProj.projectName,
    mainScene: parsedProj.mainScene,
    inputActions: parsedProj.inputActions,
    tscnCount: tscnEntries.length,
    gdCount: gdEntries.length,
    assetCount,
    commitCount,
    scenes,
    scripts,
    heuristicFlags: heuristics.flags,
    heuristicAiScore: heuristics.score,
  };
}

async function inspectArchiveInBrowser(
  file: File,
  workKey: string
): Promise<BrowserProjectDigest | Extract<LabPrecheckResponse, { rejected: true }>> {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length < 22) {
    return {
      ok: false,
      rejected: true,
      code: 'ARCHIVE_ERROR',
      message: `Файл «${file.name}» повреждён или пуст.`,
      details: 'Упакуйте папку проекта Godot 4 в корректный .zip архив и загрузите снова.',
    };
  }

  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x61 &&
    bytes[2] === 0x72 &&
    bytes[3] === 0x21
  ) {
    return {
      ok: false,
      rejected: true,
      code: 'ARCHIVE_ERROR',
      message: 'Формат .rar не поддерживается для автоматической проверки.',
      details:
        'Перепакуйте проект в обычный .zip архив (ПКМ по папке → Сжать в ZIP-файл) и прикрепите заново.',
    };
  }

  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return {
      ok: false,
      rejected: true,
      code: 'ARCHIVE_ERROR',
      message: `Файл «${file.name}» не является корректным .zip архивом.`,
      details: 'Используйте стандартный .zip архив с исходниками проекта Godot 4.',
    };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch {
    return {
      ok: false,
      rejected: true,
      code: 'ARCHIVE_ERROR',
      message: `Не удалось распаковать архив «${file.name}».`,
      details: 'Проверьте целостность .zip архива и попробуйте загрузить его снова.',
    };
  }

  const files = new Map<string, string>();
  let assetCount = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir || shouldIgnoreFilePath(entry.name)) continue;
    const norm = entry.name.replace(/\\/g, '/').replace(/^\/+/, '');
    if (isBuildCachePath(norm) || isAddonPath(norm)) continue;
    const lower = norm.toLowerCase();
    if (ASSET_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
      assetCount += 1;
      continue;
    }
    if (
      lower.endsWith('project.godot') ||
      lower.endsWith('.tscn') ||
      lower.endsWith('.gd') ||
      lower.endsWith('.tres')
    ) {
      try {
        const text = await entry.async('string');
        files.set(norm, text.slice(0, 120_000));
      } catch {
        // skip
      }
    }
  }

  return buildDigestFromFiles({
    sourceType: 'zip',
    sourceLabel: file.name,
    files,
    assetCount,
    commitCount: null,
    workKey,
  });
}

async function inspectUrlInBrowser(
  submissionUrl: string,
  workKey: string
): Promise<BrowserProjectDigest | Extract<LabPrecheckResponse, { rejected: true }>> {
  let url: URL;
  try {
    url = new URL(submissionUrl.trim());
  } catch {
    return {
      ok: false,
      rejected: true,
      code: 'INVALID_INPUT',
      message: 'Некорректная ссылка на проект.',
      details: 'Укажите публичный репозиторий GitHub или прикрепите .zip-архив прямо в форму.',
    };
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return {
      ok: false,
      rejected: true,
      code: 'INVALID_INPUT',
      message: 'Неподдерживаемый протокол ссылки.',
      details: 'Используйте ссылку на GitHub (https://github.com/...) или прикрепите .zip-архив.',
    };
  }

  const gh = parseGitHubRepoUrl(url);
  if (gh) {
    const repoRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}`,
      { headers: { Accept: 'application/vnd.github+json' } }
    );
    if (!repoRes.ok) {
      return {
        ok: false,
        rejected: true,
        code: 'REPO_NOT_FOUND',
        message:
          repoRes.status === 404
            ? `Репозиторий GitHub «${gh.owner}/${gh.repo}» не найден или он приватный.`
            : `Не удалось прочитать репозиторий «${gh.owner}/${gh.repo}» (код ${repoRes.status}).`,
        details:
          'Откройте доступ к репозиторию (Public), проверьте ссылку или загрузите .zip-архив проекта прямо в форму.',
      };
    }

    const repoData = (await repoRes.json()) as { default_branch?: string };
    const branch = gh.branch || repoData.default_branch || 'main';
    const treeRes = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
      { headers: { Accept: 'application/vnd.github+json' } }
    );
    if (!treeRes.ok) {
      return {
        ok: false,
        rejected: true,
        code: 'EMPTY_PROJECT',
        message: `В репозитории «${gh.owner}/${gh.repo}» (ветка ${branch}) не найдено файлов проекта.`,
        details: 'Убедитесь, что код залит в эту ветку, либо прикрепите .zip-архив.',
      };
    }
    const treeData = (await treeRes.json()) as {
      tree?: Array<{ path: string; type: string }>;
    };
    const blobs = (treeData.tree || []).filter((t) => t.type === 'blob');

    let commitCount: number | null = null;
    try {
      const commitsRes = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/commits?per_page=15`,
        { headers: { Accept: 'application/vnd.github+json' } }
      );
      if (commitsRes.ok) {
        const commitsData = (await commitsRes.json()) as unknown[];
        if (Array.isArray(commitsData)) commitCount = commitsData.length;
      }
    } catch {
      // ignore optional commit count
    }

    const files = new Map<string, string>();
    let assetCount = 0;
    const toFetch: string[] = [];

    for (const item of blobs) {
      const p = item.path;
      if (isBuildCachePath(p) || isAddonPath(p)) continue;
      const lower = p.toLowerCase();
      if (ASSET_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
        assetCount += 1;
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
      .slice(0, 25);

    await Promise.all(
      prioritized.map(async (relPath) => {
        const encoded = relPath
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        try {
          const r = await fetch(
            `https://raw.githubusercontent.com/${encodeURIComponent(gh.owner)}/${encodeURIComponent(gh.repo)}/${encodeURIComponent(branch)}/${encoded}`
          );
          if (r.ok) {
            const text = await r.text();
            files.set(relPath, text.slice(0, 120_000));
          }
        } catch {
          // ignore
        }
      })
    );

    return buildDigestFromFiles({
      sourceType: 'github',
      sourceLabel: `${gh.owner}/${gh.repo}@${branch}`,
      files,
      assetCount,
      commitCount,
      workKey,
    });
  }

  if (isCloudDriveHost(url.hostname)) {
    return {
      ok: false,
      rejected: true,
      code: 'UNSUPPORTED_CLOUD_LINK',
      message:
        'Ссылки на облачные диски (Яндекс.Диск / Google Drive / Mail.ru) не отдают код напрямую для проверки сцен и скриптов.',
      details:
        'Загрузите .zip-архив вашего проекта прямо в поле «Файл проекта (.zip)» ниже (ссылку на облако можно оставить выше) или укажите публичный GitHub-репозиторий.',
    };
  }

  return {
    ok: false,
    rejected: true,
    code: 'UNSUPPORTED_CLOUD_LINK',
    message: 'В режиме статического сайта напрямую проверяются только ссылки на публичный GitHub или загруженные .zip-архивы.',
    details:
      'Укажите ссылку на публичный GitHub-репозиторий или выберите файл .zip с компьютера прямо в этой форме.',
  };
}

export async function runBrowserLocalPrecheck(params: {
  workKey: string;
  workLabel: string;
  submissionUrl?: string;
  archiveFile?: File | null;
  settings: AiPrecheckSettings;
  fallbackNote?: string;
}): Promise<LabPrecheckResponse> {
  const { workKey, workLabel, submissionUrl, archiveFile, settings, fallbackNote } = params;

  const stage1 = archiveFile
    ? await inspectArchiveInBrowser(archiveFile, workKey)
    : await inspectUrlInBrowser(submissionUrl || '', workKey);

  if ('rejected' in stage1 && stage1.rejected) {
    return stage1;
  }

  const digest = stage1 as BrowserProjectDigest;
  const corpus = [
    digest.scenes.map((s) => `${s.nodes.join(' ')} ${s.signals.join(' ')}`).join(' '),
    digest.scripts.map((s) => s.content).join('\n'),
  ]
    .join('\n')
    .toLowerCase();

  const labChecks: Record<string, { label: string; tokens: string[] }[]> = {
    lab_1: [
      {
        label: 'UI-узлы (Control/Container/CanvasLayer)',
        tokens: ['control', 'container', 'canvaslayer', 'panel'],
      },
      { label: 'Элементы взаимодействия (Button/Label/LineEdit)', tokens: ['button', 'label', 'lineedit'] },
      { label: 'Обработка нажатий / смена сцены', tokens: ['pressed', 'change_scene', 'connect'] },
    ],
    lab_2: [
      {
        label: 'Персонаж и физика (CharacterBody2D/move_and_slide)',
        tokens: ['characterbody2d', 'move_and_slide'],
      },
      {
        label: 'Коллизии / предметы (CollisionShape2D/Area2D)',
        tokens: ['collisionshape2d', 'area2d', 'body_entered'],
      },
      {
        label: 'Анимация или управление вводом',
        tokens: ['animatedsprite2d', 'animationplayer', 'input.'],
      },
    ],
    lab_3: [
      { label: 'Ресурсы (Resource/class_name)', tokens: ['resource', 'class_name'] },
      { label: 'Инвентарь (GridContainer/слоты)', tokens: ['gridcontainer', 'inventory', 'slot'] },
      { label: 'Сигналы подбора/обновления', tokens: ['signal ', 'emit('] },
    ],
    lab_4: [
      { label: 'Логика кликера и интерфейс', tokens: ['button', 'pressed', 'label'] },
      { label: 'Эффекты или таймер (Tween/Timer)', tokens: ['create_tween', 'tween', 'timer'] },
      {
        label: 'Сохранение прогресса (ConfigFile/FileAccess/user://)',
        tokens: ['configfile', 'fileaccess', 'user://'],
      },
    ],
    lab_5: [
      {
        label: 'Сетевой транспорт (ENetMultiplayerPeer/WebSocket)',
        tokens: ['enetmultiplayerpeer', 'websocketmultiplayerpeer', 'multiplayer'],
      },
      { label: 'Хост / клиент (create_server/create_client)', tokens: ['create_server', 'create_client'] },
      {
        label: 'Синхронизация (@rpc/MultiplayerSpawner)',
        tokens: ['@rpc', 'multiplayerspawner', 'multiplayersynchronizer'],
      },
    ],
    lab_6: [
      {
        label: '3D-сцена (Node3D/Camera3D/MeshInstance3D)',
        tokens: ['node3d', 'camera3d', 'meshinstance3d'],
      },
      {
        label: '3D-физика (CharacterBody3D/Area3D/RigidBody3D)',
        tokens: ['characterbody3d', 'area3d', 'rigidbody3d', 'collisionshape3d'],
      },
      {
        label: 'Логика головоломки/триггеров',
        tokens: ['body_entered', 'rotate', 'transform', 'position'],
      },
    ],
  };

  const checks = labChecks[workKey] || [
    { label: 'Сцены (.tscn)', tokens: ['[node', 'node', 'control'] },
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

  if (digest.gdCount > 0 && digest.scripts.every((s) => s.lines < 5)) {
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
        : [
            fallbackNote ||
              'Проверка структуры .tscn / .gd и эвристики выполнена локально в браузере без ИИ-ключей.',
          ],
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
    summary:
      fallbackNote ||
      `Локальная проверка в браузере (без сервера и ИИ): совпадение с требованиями ${matched}/${checks.length}.`,
  };
}
