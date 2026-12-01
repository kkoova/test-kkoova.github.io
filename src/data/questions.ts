export type QuestionKind =
  | 'choice'
  | 'multi'
  | 'node_pick'
  | 'tree'
  | 'linepick'
  | 'reorder'
  | 'selects'
  | 'match';

export interface NodeOption {
  name: string;
  nodeType:
    | 'Area2D'
    | 'CharacterBody2D'
    | 'Sprite2D'
    | 'CollisionShape2D'
    | 'RigidBody2D'
    | 'Node2D'
    | 'Control'
    | 'AnimatedSprite2D'
    | 'MeshInstance3D'
    | 'Node3D'
    | 'Camera3D'
    | 'DirectionalLight3D';
  hint?: string;
}

export interface SelectField {
  label: string;
  options: string[];
}

export interface Question {
  id: number;
  section: string;
  type: string;
  kind: QuestionKind;
  title: string;
  desc: string;
  context?: string;
  code?: string[];
  options?: [string, string][];
  nodes?: NodeOption[];
  pool?: string[];
  slots?: string[];
  items?: string[];
  fields?: SelectField[];
  pairs?: [string, string][];
  matchOptions?: string[];
  correct:
    | string
    | string[]
    | number
    | { root: string; second?: string; unorderedTail?: string[]; strictOrder?: string[] };
  explanation: string;
}

export const QUESTIONS: Question[] = [
  {
    id: 1,
    section: '01. Инициализация сцены',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'С чего начинается сцена управляемого персонажа?',
    desc: 'Ты создаёшь игрового персонажа, которым управляет игрок (через move_and_slide). Персонаж должен иметь физическое тело, форму столкновений и отображать картинку. Какую иерархию узлов выбрать?',
    context: 'Ограничение: персонаж должен корректно взаимодействовать с физикой 2D-мира и стенами.',
    options: [
      ['A', 'Node2D → Sprite2D → CollisionShape2D'],
      ['B', 'CharacterBody2D → CollisionShape2D + Sprite2D'],
      ['C', 'Area2D → Camera2D → Sprite2D'],
      ['D', 'RigidBody2D → TileMapLayer → AnimatedSprite2D'],
    ],
    correct: 'B',
    explanation:
      'Для управляемого персонажа используется CharacterBody2D в корне, а CollisionShape2D и Sprite2D добавляются как его дочерние узлы.',
  },
  {
    id: 2,
    section: '01. Инициализация сцены',
    type: 'Выбор узла',
    kind: 'node_pick',
    title: 'Определи узел по назначению',
    desc: 'Какой узел используют для создания невидимой области-триггера, которая фиксирует вход объектов (например, подбор монеты или зону финиша), но не блокирует их движение физически?',
    nodes: [
      { name: 'Area2D', nodeType: 'Area2D' },
      { name: 'CharacterBody2D', nodeType: 'CharacterBody2D' },
      { name: 'Sprite2D', nodeType: 'Sprite2D' },
      { name: 'CollisionShape2D', nodeType: 'CollisionShape2D' },
    ],
    correct: 'Area2D',
    explanation:
      'Area2D обнаруживает пересечения с телами и другими зонами через сигналы (body_entered, area_entered), не создавая твёрдого препятствия.',
  },
  {
    id: 3,
    section: '01. Инициализация сцены',
    type: 'Дерево сцены',
    kind: 'tree',
    title: 'Собери дерево сцены персонажа',
    desc: 'Распредели узлы по правильной иерархии. Выбери корневой узел и два его дочерних узла.',
    context: 'Корневым узлом должен быть CharacterBody2D, а визуал и форма столкновения — его дочерними узлами.',
    pool: ['CollisionShape2D', 'Sprite2D', 'CharacterBody2D'],
    slots: ['ROOT (корневой узел)', 'CHILD (дочерний узел 1)', 'CHILD (дочерний узел 2)'],
    correct: {
      root: 'CharacterBody2D',
      unorderedTail: ['CollisionShape2D', 'Sprite2D'],
    },
    explanation:
      'Корневым узлом сцены персонажа является CharacterBody2D, а Sprite2D и CollisionShape2D располагаются на одном уровне как его дети.',
  },
  {
    id: 4,
    section: '01. Инициализация сцены',
    type: 'Анализ GDScript',
    kind: 'choice',
    title: 'Какой тип данных нужен для счётчика?',
    desc: 'Скрипт хранит количество собранных монет и увеличивает его на 1 при каждом подборе: coins = coins + 1. Какое объявление переменной корректно?',
    options: [
      ['A', 'var coins: String = 0'],
      ['B', 'var coins: int = 0'],
      ['C', 'const coins = 0'],
      ['D', 'var coins: bool = false'],
    ],
    correct: 'B',
    explanation:
      'Количество монет — это изменяемое целое число, поэтому подходит переменная var coins: int = 0. Константа const не позволяет изменять значение.',
  },
  {
    id: 5,
    section: '01. Инициализация сцены',
    type: 'Поиск ошибки в коде',
    kind: 'linepick',
    title: 'Найди строку, которая ломает падение',
    desc: 'Персонаж должен двигаться по горизонтали и свободно падать вниз под действием гравитации (гравитация уже добавляется к velocity.y ранее). Выбери строку, которая ошибочно сбрасывает вертикальную скорость.',
    code: [
      'extends CharacterBody2D',
      '@export var speed: float = 220.0',
      '',
      'func _physics_process(delta):',
      '    var direction = Input.get_axis("ui_left", "ui_right")',
      '    velocity.x = direction * speed',
      '    velocity.y = 0',
      '    move_and_slide()',
    ],
    context: 'Нажми на строку в редакторе кода, которую нужно убрать или исправить.',
    correct: 7,
    explanation:
      'Строка 7 (velocity.y = 0) каждый физический кадр обнуляет вертикальную скорость, из-за чего персонаж перестаёт падать и прыгать.',
  },
  {
    id: 6,
    section: '01. Инициализация сцены',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Сигнал зоны или проверка расстояния?',
    desc: 'Дверь должна открываться, когда игрок стоит рядом с ней и нажимает клавишу взаимодействия. Какой способ лучше подходит для определения, что игрок находится в зоне двери?',
    options: [
      ['A', 'Каждый кадр в _process перебирать все объекты на уровне и считать расстояние'],
      ['B', 'Использовать Area2D с сигналом body_entered / body_exited, а нажатие клавиши проверять отдельно'],
      ['C', 'Запустить бесконечный цикл while внутри _ready()'],
      ['D', 'Проверять Input.is_action_just_pressed() один раз внутри _init()'],
    ],
    correct: 'B',
    explanation:
      'Area2D с сигналами body_entered и body_exited оптимально отслеживает нахождение игрока в триггере без лишних расчётов расстояний.',
  },
  {
    id: 7,
    section: '02. Базовые системы',
    type: 'Множественный выбор',
    kind: 'multi',
    title: 'Работа с Input Map в Godot',
    desc: 'Отметь ВСЕ верные утверждения о настройке и использовании карты ввода (Input Map).',
    options: [
      ['A', 'Действия создаются в Project → Project Settings → Input Map'],
      ['B', 'На одно действие можно назначить сразу несколько клавиш (например, A и Стрелка влево)'],
      ['C', 'Имя действия в коде должно точно совпадать с именем, заданным в Input Map'],
      ['D', 'Input Map работает только для кнопок мыши, а клавиатура настраивается в Inspector'],
      ['E', 'Для одиночного срабатывания при нажатии используется Input.is_action_just_pressed()'],
    ],
    correct: ['A', 'B', 'C', 'E'],
    explanation:
      'Input Map объединяет клавиши клавиатуры, мышь и геймпад под общими именами действий. Вариант D неверен.',
  },
  {
    id: 8,
    section: '02. Базовые системы',
    type: 'Порядок выполнения',
    kind: 'reorder',
    title: 'Восстанови жизненный цикл узла',
    desc: 'Расположи стандартные методы жизненного цикла Node в хронологическом порядке — от создания объекта в памяти до его удаления из сцены.',
    items: [
      '_process(delta) — вызывается каждый кадр во время работы сцены',
      '_enter_tree() — узел добавляется в дерево сцены (SceneTree)',
      '_ready() — узел и все его дочерние узлы полностью инициализированы',
      '_exit_tree() — узел покидает дерево сцены перед удалением',
      '_init() — объект создаётся в памяти до добавления в сцену',
    ],
    context: 'Перетаскивай строки или используй стрелки вверх/вниз для сортировки сверху вниз.',
    correct: [
      '_init() — объект создаётся в памяти до добавления в сцену',
      '_enter_tree() — узел добавляется в дерево сцены (SceneTree)',
      '_ready() — узел и все его дочерние узлы полностью инициализированы',
      '_process(delta) — вызывается каждый кадр во время работы сцены',
      '_exit_tree() — узел покидает дерево сцены перед удалением',
    ],
    explanation:
      'Канонический порядок в Godot: _init() при создании объекта → _enter_tree() при входе в дерево → _ready() после готовности детей → _process(delta) в игровом цикле → _exit_tree() при выходе.',
  },
  {
    id: 9,
    section: '02. Базовые системы',
    type: 'Настройка Inspector',
    kind: 'selects',
    title: 'Настрой CollisionShape2D для персонажа',
    desc: 'Персонажу нужна активная прямоугольная форма столкновения. Выбери правильные параметры для узла CollisionShape2D.',
    fields: [
      {
        label: 'Свойство Shape',
        options: ['Не назначено', 'RectangleShape2D', 'CircleShape2D', 'WorldBoundaryShape2D'],
      },
      { label: 'Свойство Disabled', options: ['On', 'Off'] },
      {
        label: 'Узел должен быть дочерним для',
        options: ['Camera2D', 'CharacterBody2D', 'CanvasLayer', 'Timer'],
      },
      {
        label: 'Назначение узла',
        options: [
          'Визуальный эффект',
          'Физическая форма столкновения',
          'Хранение текстуры',
          'Обработка ввода',
        ],
      },
    ],
    correct: ['RectangleShape2D', 'Off', 'CharacterBody2D', 'Физическая форма столкновения'],
    explanation:
      'Для прямоугольной коллизии задаётся RectangleShape2D, флаг Disabled должен быть выключен (Off), а сам узел размещается внутри физического тела (CharacterBody2D).',
  },
  {
    id: 10,
    section: '02. Базовые системы',
    type: 'Результат выполнения',
    kind: 'choice',
    title: 'Что выведет этот код в Output?',
    desc: 'Проследи за изменением переменной health и выбери число, которое будет напечатано.',
    code: ['var health = 10', 'health -= 3', 'health = health * 2', 'print(health)'],
    options: [
      ['A', '7'],
      ['B', '14'],
      ['C', '20'],
      ['D', '13'],
    ],
    correct: 'B',
    explanation: 'Сначала 10 - 3 = 7, затем 7 * 2 = 14.',
  },
  {
    id: 11,
    section: '02. Базовые системы',
    type: 'Выбор узла',
    kind: 'node_pick',
    title: 'Узел для отображения 2D-текстуры',
    desc: 'Какой узел используется для простого вывода статического 2D-изображения (текстуры) в игровом мире без встроенной покадровой анимации и без собственной физики?',
    nodes: [
      { name: 'Sprite2D', nodeType: 'Sprite2D' },
      { name: 'Area2D', nodeType: 'Area2D' },
      { name: 'RigidBody2D', nodeType: 'RigidBody2D' },
      { name: 'Node2D', nodeType: 'Node2D' },
    ],
    correct: 'Sprite2D',
    explanation: 'Sprite2D предназначен специально для отрисовки 2D-текстур в сцене.',
  },
  {
    id: 12,
    section: '02. Базовые системы',
    type: 'Дерево сцены',
    kind: 'tree',
    title: 'Собери структуру игрового HUD',
    desc: 'Построй иерархию интерфейса: экранный слой должен оставаться поверх камеры, внутри него должен лежать вертикальный контейнер, а в контейнере — два элемента интерфейса.',
    context: 'Элементы внутри VBoxContainer (шкала здоровья и счётчик монет) являются равноправными дочерними узлами.',
    pool: ['CanvasLayer', 'VBoxContainer', 'HealthBar (ProgressBar)', 'CoinsLabel (Label)'],
    slots: [
      'ROOT (экранный слой поверх камеры)',
      'CHILD (вертикальный контейнер)',
      'CHILD контейнера (элемент HUD 1)',
      'CHILD контейнера (элемент HUD 2)',
    ],
    correct: {
      root: 'CanvasLayer',
      second: 'VBoxContainer',
      unorderedTail: ['HealthBar (ProgressBar)', 'CoinsLabel (Label)'],
    },
    explanation:
      'CanvasLayer фиксирует интерфейс в координатах экрана, VBoxContainer выстраивает вложенные элементы столбцом, а ProgressBar и Label лежат внутри контейнера.',
  },
  {
    id: 13,
    section: '02. Базовые системы',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Физический узел для падающего камня',
    desc: 'На камень должна автоматически действовать гравитация, он должен сталкиваться с землёй, катиться и отскакивать по законам физики без ручного расчёта траектории.',
    options: [
      ['A', 'StaticBody2D'],
      ['B', 'Area2D'],
      ['C', 'RigidBody2D'],
      ['D', 'Node2D'],
    ],
    correct: 'C',
    explanation:
      'RigidBody2D полностью моделируется физическим движком (гравитация, масса, трение, отскок). StaticBody2D не двигается, а Area2D не имеет твёрдых столкновений.',
  },
  {
    id: 14,
    section: '03. Диагностика и отладка',
    type: 'Анализ цикла',
    kind: 'choice',
    title: 'Что выведет цикл for?',
    desc: 'Проанализируй работу цикла range(4) и определи итоговое значение переменной total, которое появится в консоли.',
    code: ['var total = 0', 'for i in range(4):', '    total += i', 'print(total)'],
    options: [
      ['A', '4'],
      ['B', '6'],
      ['C', '10'],
      ['D', '3'],
    ],
    correct: 'B',
    explanation: 'range(4) генерирует значения 0, 1, 2, 3. Их сумма: 0 + 1 + 2 + 3 = 6.',
  },
  {
    id: 15,
    section: '03. Диагностика и отладка',
    type: 'Сопоставление',
    kind: 'match',
    title: 'Соедини сигналы и свойства Area2D с их ролью',
    desc: 'Для каждого элемента API выбери точное описание его работы в Godot.',
    pairs: [
      ['body_entered', 'Срабатывает, когда физическое тело входит в Area2D'],
      ['area_exited', 'Срабатывает, когда другая Area2D покидает область'],
      ['queue_free()', 'Удаляет узел безопасно в конце текущего кадра'],
      ['monitoring', 'Включает или отключает обнаружение пересечений'],
    ],
    matchOptions: [
      'Удаляет узел безопасно в конце текущего кадра',
      'Включает или отключает обнаружение пересечений',
      'Срабатывает, когда физическое тело входит в Area2D',
      'Срабатывает, когда другая Area2D покидает область',
    ],
    correct: [
      'Срабатывает, когда физическое тело входит в Area2D',
      'Срабатывает, когда другая Area2D покидает область',
      'Удаляет узел безопасно в конце текущего кадра',
      'Включает или отключает обнаружение пересечений',
    ],
    explanation:
      'body_entered реагирует на физические тела (CharacterBody2D/RigidBody2D), area_exited — на выход другой Area2D, monitoring управляет активностью зоны, а queue_free() безопасно удаляет узел.',
  },
  {
    id: 16,
    section: '03. Диагностика и отладка',
    type: 'Поиск ошибки в коде',
    kind: 'linepick',
    title: 'Почему сцену снаряда нельзя выбрать в Inspector?',
    desc: 'Программист хочет назначать сцену снаряда через панель Inspector прямо в редакторе, но поле не появляется. Выбери строку, которую нужно заменить на @export var projectile_scene: PackedScene.',
    code: [
      'extends Node2D',
      '',
      'var projectile_scene = preload("res://projectile.tscn")',
      '@export var damage: int = 10',
      '',
      'func shoot():',
      '    var projectile = projectile_scene.instantiate()',
      '    get_tree().current_scene.add_child(projectile)',
    ],
    context: 'Нажми на строку с жёстко заданным путём к сцене.',
    correct: 3,
    explanation:
      'В строке 3 переменная объявлена без @export и жёстко привязана к preload("res://projectile.tscn"), поэтому её нельзя переопределить через Inspector.',
  },
  {
    id: 17,
    section: '03. Диагностика и отладка',
    type: 'Множественный выбор',
    kind: 'multi',
    title: 'Возможности базового узла Node2D',
    desc: 'Отметь ВСЕ верные утверждения о базовом 2D-узле Node2D.',
    options: [
      ['A', 'Имеет позицию (position), вращение (rotation) и масштаб (scale) в 2D-пространстве'],
      ['B', 'Может служить родительским узлом для группировки нескольких Sprite2D'],
      ['C', 'Сам по себе автоматически обнаруживает физические столкновения'],
      ['D', 'Поддерживает свойства transform и global_position'],
      ['E', 'Является обязательным корнем абсолютно каждой сцены в Godot (включая UI)'],
    ],
    correct: ['A', 'B', 'D'],
    explanation:
      'Node2D даёт базовую 2D-трансформацию и группировку, но не имеет физики (C неверно), а для UI используются узлы Control (E неверно).',
  },
  {
    id: 18,
    section: '03. Диагностика и отладка',
    type: 'Настройка кода',
    kind: 'selects',
    title: 'Создание объекта из PackedScene',
    desc: 'В скрипте есть ссылка на заранее загруженную сцену. Выбери правильные методы и тип ресурса для спавна объекта в дерево сцены.',
    fields: [
      {
        label: 'Создать экземпляр сцены',
        options: ['load()', 'instantiate()', 'queue_free()', 'emit_signal()'],
      },
      {
        label: 'Добавить созданный узел в дерево',
        options: ['add_child()', 'remove_child()', 'move_and_slide()', 'look_at()'],
      },
      {
        label: 'Тип ресурса сохранённой сцены',
        options: ['PackedScene', 'Texture2D', 'AudioStream', 'Font'],
      },
    ],
    correct: ['instantiate()', 'add_child()', 'PackedScene'],
    explanation:
      'Сцена хранится как ресурс типа PackedScene. Метод instantiate() создаёт её копию в памяти, а add_child() добавляет узел в текущее дерево сцены.',
  },
  {
    id: 19,
    section: '03. Диагностика и отладка',
    type: 'Порядок строк кода',
    kind: 'reorder',
    title: 'Собери рабочий обработчик движения',
    desc: 'Расставь строки GDScript в правильном порядке, чтобы персонаж считывал ввод и перемещался в физическом цикле.',
    items: [
      '    move_and_slide()',
      'func _physics_process(delta):',
      '    var direction = Input.get_axis("ui_left", "ui_right")',
      '    velocity.x = direction * speed',
    ],
    context: 'Начни с объявления функции, затем получи направление, задай скорость и примени движение.',
    correct: [
      'func _physics_process(delta):',
      '    var direction = Input.get_axis("ui_left", "ui_right")',
      '    velocity.x = direction * speed',
      '    move_and_slide()',
    ],
    explanation:
      'Внутри _physics_process сначала вычисляется direction, затем устанавливается velocity.x, и только после этого вызывается move_and_slide().',
  },
  {
    id: 20,
    section: '03. Диагностика и отладка',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Как сохранить счёт при смене уровней?',
    desc: 'В игре несколько уровней (отдельных сцен). Общее количество собранных монет должно сохраняться при переходе с уровня на уровень. Какое решение в Godot подходит лучше всего?',
    options: [
      ['A', 'Создать глобальный скрипт через Project Settings → Autoload и хранить счёт в нём'],
      ['B', 'Объявить одинаковую обычную переменную в скрипте каждого уровня'],
      ['C', 'Хранить счёт только внутри локальной переменной функции _ready()'],
      ['D', 'Создать отдельный Sprite2D и записывать число монет в его угол поворота rotation'],
    ],
    correct: 'A',
    explanation:
      'Autoload (синглтон) существует на протяжении всей работы игры и не удаляется при смене сцен через change_scene_to_file().',
  },
  {
    id: 21,
    section: '04. Финальная проверка',
    type: 'Анализ условий',
    kind: 'choice',
    title: 'Составь условие открытия сундука',
    desc: 'Игрок может открыть сундук только при одновременном выполнении двух условий: у него есть ключ (has_key == true) И его здоровье строго больше нуля. Какая запись верна?',
    code: ['var has_key: bool = true', 'var health: int = 50', '', '# Какое условие подставить вместо <?> ?', 'if <?>:', '    open_chest()'],
    options: [
      ['A', 'if has_key or health > 0:'],
      ['B', 'if has_key and health > 0:'],
      ['C', 'if not has_key and health > 0:'],
      ['D', 'if has_key == health:'],
    ],
    correct: 'B',
    explanation:
      'Для одновременного выполнения обоих условий используется логический оператор and: has_key and health > 0.',
  },
  {
    id: 22,
    section: '04. Финальная проверка',
    type: 'Настройка физики',
    kind: 'selects',
    title: 'Настрой обнаружение предмета игроком',
    desc: 'Игрок должен свободно проходить сквозь монету и при этом собирать её. Выбери правильную конфигурацию узлов и слоёв.',
    fields: [
      {
        label: 'Игрок: тип корневого узла',
        options: ['CharacterBody2D', 'Area2D', 'StaticBody2D', 'Control'],
      },
      {
        label: 'Монета: тип корневого узла',
        options: ['Area2D', 'CharacterBody2D', 'Camera2D', 'CanvasLayer'],
      },
      {
        label: 'На каких слоях монета ищет игрока',
        options: ['Collision Mask', 'Z Index', 'Texture Filter', 'Anchor'],
      },
      {
        label: 'Сигнал монеты при касании игроком',
        options: ['body_entered', 'pressed', 'timeout', 'draw'],
      },
    ],
    correct: ['CharacterBody2D', 'Area2D', 'Collision Mask', 'body_entered'],
    explanation:
      'Игрок — CharacterBody2D, монета — Area2D. Collision Mask у Area2D определяет, слои каких объектов она сканирует, а сигнал body_entered срабатывает при входе тела.',
  },
  {
    id: 23,
    section: '04. Финальная проверка',
    type: 'Выбор архитектуры',
    kind: 'choice',
    title: 'Как правильно реализовать паузу в игре?',
    desc: 'При нажатии Esc игра должна останавливаться, а меню паузы должно оставаться интерактивным поверх уровня. Какой подход правильный в Godot?',
    options: [
      ['A', 'Поставить паузу через get_tree().paused = true и задать меню паузы Process Mode = Always (или When Paused)'],
      ['B', 'Добавить скрипт с проверкой паузы внутрь каждого Sprite2D на уровне'],
      ['C', 'Заморозить игру с помощью бесконечного цикла while true: pass'],
      ['D', 'Удалить текущую сцену через queue_free(), а при снятии паузы загружать уровень заново'],
    ],
    correct: 'A',
    explanation:
      'get_tree().paused = true останавливает игровой мир, а Process Mode = Always позволяет меню паузы продолжать принимать клики и нажатие Esc.',
  },
  {
    id: 24,
    section: '04. Финальная проверка',
    type: 'Поиск ошибки в коде',
    kind: 'linepick',
    title: 'Почему кнопка срабатывает сразу при запуске, а не по клику?',
    desc: 'Кнопка StartButton должна запускать игру только при нажатии на неё, но переход на сцену происходит мгновенно в момент загрузки меню. Найди строку с ошибкой подключения сигнала.',
    code: [
      'extends Control',
      '',
      'func _ready():',
      '    $StartButton.pressed.connect(start_game())',
      '',
      'func start_game():',
      '    get_tree().change_scene_to_file("res://game.tscn")',
    ],
    context: 'Обрати внимание на синтаксис передачи функции в метод connect() в GDScript 4.',
    correct: 4,
    explanation:
      'В строке 4 написаны лишние скобки у start_game(). Из-за этого функция вызывается сразу в _ready(), а в connect() нужно передавать ссылку Callable без скобок: connect(start_game).',
  },
  {
    id: 25,
    section: '04. Финальная проверка',
    type: 'Множественный выбор',
    kind: 'multi',
    title: 'Инструменты отладки в Godot',
    desc: 'Во время запуска сцена ведёт себя неожиданно. Какие действия реально помогают найти причину ошибки? Отметь ВСЕ верные варианты.',
    options: [
      ['A', 'Выводить значения ключевых переменных в консоль с помощью print()'],
      ['B', 'Изучать вкладку Debugger → Errors / Stack Trace'],
      ['C', 'Открывать Remote Scene Tree во время запущенной игры и проверять текущие узлы'],
      ['D', 'Удалить все сигналы в проекте, чтобы скрыть предупреждения'],
      ['E', 'Проверять правильность путей к ресурсам (res://...) и точные имена узлов ($NodeName)'],
    ],
    correct: ['A', 'B', 'C', 'E'],
    explanation:
      'print(), Debugger, Remote Scene Tree и проверка путей/имён — основные рабочие инструменты отладки в Godot.',
  },
  {
    id: 26,
    section: '04. Финальная проверка',
    type: 'Сопоставление',
    kind: 'match',
    title: 'Выбери подходящий инструмент для задачи',
    desc: 'Сопоставь каждую задачу разработки с подходящим узлом или классом Godot.',
    pairs: [
      ['Отобразить текстовый счётчик на экране', 'Label'],
      ['Отсчитать задержку перед перезарядкой без счётчика в _process', 'Timer'],
      ['Автоматически выстроить элементы интерфейса в ряд или столбец', 'Container'],
      ['Загрузить и создать копию префаба/сцены во время игры', 'PackedScene'],
    ],
    matchOptions: ['PackedScene', 'Label', 'Container', 'Timer'],
    correct: ['Label', 'Timer', 'Container', 'PackedScene'],
    explanation:
      'Label выводит текст, Timer отсчитывает время и шлёт сигнал timeout, Container управляет компоновкой UI, а PackedScene хранит шаблон сцены.',
  },
  {
    id: 27,
    section: '04. Финальная проверка',
    type: 'Комплексная диагностика',
    kind: 'multi',
    title: 'Финальный инцидент: монета не подбирается',
    desc: 'Монета видна на экране, но игрок проходит сквозь неё и функция подбора не срабатывает. Какие проверки логично выполнить в первую очередь?',
    context: 'Сцена монеты: Area2D (root) → Sprite2D + CollisionShape2D. Игрок: CharacterBody2D. Подключён сигнал body_entered.',
    options: [
      ['A', 'Проверить, что у CollisionShape2D монеты назначена Shape и не включён флаг Disabled'],
      ['B', 'Проверить пересечение Collision Mask монеты и Collision Layer игрока'],
      ['C', 'Убедиться, что сигнал body_entered реально подключён к методу-обработчику в скрипте'],
      ['D', 'Перекрасить текстуру Sprite2D в красный цвет'],
      ['E', 'Проверить, что у Area2D включено свойство Monitoring = true'],
    ],
    correct: ['A', 'B', 'C', 'E'],
    explanation:
      'Цвет спрайта (D) никак не влияет на физику. Все остальные пункты (форма коллизии, слои/маски, подключение сигнала, флаг Monitoring) — реальные причины, почему Area2D не срабатывает.',
  },
];

export const FINAL_EXAM_QUESTIONS: Question[] = [
  // === 01. Интерфейс (UI) и сцены (8 вопросов: 101–108) ===
  {
    id: 101,
    section: '01. Интерфейс (UI) и сцены',
    type: 'Выбор узла',
    kind: 'node_pick',
    title: 'Базовый узел для элементов интерфейса',
    desc: 'Какой узел является основой для всех элементов интерфейса (кнопок, текстовых меток, панелей и контейнеров), управляет якорями (Anchors) и размерами на экране?',
    nodes: [
      { name: 'Control', nodeType: 'Control' },
      { name: 'Node2D', nodeType: 'Node2D' },
      { name: 'Node3D', nodeType: 'Node3D' },
      { name: 'RigidBody2D', nodeType: 'RigidBody2D' },
    ],
    correct: 'Control',
    explanation:
      'Control — базовый класс для всего GUI в Godot. От него наследуются Button, Label, Panel и все контейнеры.',
  },
  {
    id: 102,
    section: '01. Интерфейс (UI) и сцены',
    type: 'Дерево сцены',
    kind: 'tree',
    title: 'Собери иерархию стартового меню',
    desc: 'Выстрой правильную вложенность интерфейса: корневой узел GUI, внутри него вертикальный контейнер, а внутри контейнера — заголовок и кнопка запуска.',
    context: 'Label и Button должны находиться на одном уровне внутри VBoxContainer.',
    pool: ['Button', 'VBoxContainer', 'Control', 'Label'],
    slots: [
      'ROOT (корневой узел UI)',
      'CHILD (вертикальный контейнер)',
      'CHILD контейнера (элемент 1)',
      'CHILD контейнера (элемент 2)',
    ],
    correct: {
      root: 'Control',
      second: 'VBoxContainer',
      unorderedTail: ['Label', 'Button'],
    },
    explanation:
      'Корнем UI-сцены служит Control, внутри располагается VBoxContainer для вертикального выравнивания, а Label и Button являются его дочерними элементами.',
  },
  {
    id: 103,
    section: '01. Интерфейс (UI) и сцены',
    type: 'Настройка Inspector',
    kind: 'selects',
    title: 'Настройка адаптивного интерфейса и поля ввода',
    desc: 'Ты создаёшь экран ввода имени игрока. Выбери подходящие инструменты и параметры в Inspector.',
    fields: [
      {
        label: 'Узел для ввода одной строки текста',
        options: ['Label', 'LineEdit', 'TextureRect', 'Area2D'],
      },
      {
        label: 'Какой параметр задаёт привязку UI к краям или центру экрана',
        options: ['Anchors Preset', 'Collision Mask', 'Gravity Scale', 'Z Index'],
      },
      {
        label: 'Контейнер для добавления внутренних отступов от краёв',
        options: ['MarginContainer', 'Timer', 'Node2D', 'TileMapLayer'],
      },
      {
        label: 'Свойство, позволяющее кнопке растягиваться внутри контейнера',
        options: ['Size Flags', 'Monitoring', 'One Shot', 'Top Level'],
      },
    ],
    correct: ['LineEdit', 'Anchors Preset', 'MarginContainer', 'Size Flags'],
    explanation:
      'LineEdit принимает ввод текста, Anchors Preset фиксирует привязку к экрану, MarginContainer добавляет поля, а Size Flags управляет поведением элемента внутри контейнера.',
  },
  {
    id: 104,
    section: '01. Интерфейс (UI) и сцены',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Единое оформление всех кнопок меню',
    desc: 'В интерфейсе 10 кнопок. Нужно сделать им общий фон, скруглённые углы, цвет рамки и шрифт так, чтобы стиль можно было поменять в одном месте для всех сразу. Что использовать?',
    options: [
      ['A', 'Создать ресурс Theme (с настроенным StyleBoxFlat) и назначить его корневому узлу Control'],
      ['B', 'Нарисовать каждую кнопку вручную поверх Sprite2D в графическом редакторе'],
      ['C', 'Менять цвета каждой кнопки по очереди в цикле внутри _process(delta)'],
      ['D', 'Поместить все кнопки внутрь RigidBody2D'],
    ],
    correct: 'A',
    explanation:
      'Ресурс Theme, назначенный родительскому Control, автоматически распространяет стили (StyleBoxFlat, шрифты, цвета) на все дочерние элементы интерфейса.',
  },
  {
    id: 105,
    section: '01. Интерфейс (UI) и сцены',
    type: 'Поиск ошибки в коде',
    kind: 'linepick',
    title: 'Почему не срабатывает переход на игровую сцену?',
    desc: 'После нажатия на кнопку «Играть» сцена должна переключиться на файл game.tscn в папке scenes, но переход не выполняется. Найди строку с ошибкой.',
    code: [
      'extends Control',
      '',
      'func _on_play_button_pressed():',
      '    $PlayButton.disabled = true',
      '    get_tree().change_scene_to_file("res://scenes/game")',
    ],
    context: 'Обрати внимание на формат пути к файлу сцены.',
    correct: 5,
    explanation:
      'В строке 5 не указано расширение файла .tscn. Правильно: get_tree().change_scene_to_file("res://scenes/game.tscn").',
  },
  {
    id: 106,
    section: '01. Интерфейс (UI) и сцены',
    type: 'Множественный выбор',
    kind: 'multi',
    title: 'Зачем в интерфейсе используют контейнеры?',
    desc: 'Отметь ВСЕ верные утверждения о работе узлов-контейнеров (VBoxContainer, HBoxContainer, GridContainer, CenterContainer).',
    options: [
      ['A', 'Автоматически выстраивают дочерние Control в столбец, строку, сетку или по центру'],
      ['B', 'Пересчитывают положение и размер вложенных элементов при изменении размера окна'],
      ['C', 'Позволяют настраивать расстояние между элементами через Theme Overrides → Constants → Separation'],
      ['D', 'Отвечают за физическое столкновение элементов интерфейса с игроком'],
      ['E', 'Упрощают адаптацию интерфейса под экраны разных пропорций'],
    ],
    correct: ['A', 'B', 'C', 'E'],
    explanation:
      'Контейнеры автоматически управляют раскладкой, отступами и адаптацией GUI при смене разрешения, но не участвуют в физике.',
  },
  {
    id: 107,
    section: '01. Интерфейс (UI) и сцены',
    type: 'Сопоставление',
    kind: 'match',
    title: 'Элементы пользовательского интерфейса и их роли',
    desc: 'Сопоставь каждый UI-узел с задачей, для которой он предназначен.',
    pairs: [
      ['Label', 'Вывод статического или обновляемого текста на экран'],
      ['LineEdit', 'Поле для ввода текстовых данных пользователем'],
      ['TextureRect', 'Отображение картинки или иконки внутри интерфейса Control'],
      ['CanvasLayer', 'Фиксация интерфейса поверх игровой камеры'],
    ],
    matchOptions: [
      'Фиксация интерфейса поверх игровой камеры',
      'Отображение картинки или иконки внутри интерфейса Control',
      'Вывод статического или обновляемого текста на экран',
      'Поле для ввода текстовых данных пользователем',
    ],
    correct: [
      'Вывод статического или обновляемого текста на экран',
      'Поле для ввода текстовых данных пользователем',
      'Отображение картинки или иконки внутри интерфейса Control',
      'Фиксация интерфейса поверх игровой камеры',
    ],
    explanation:
      'Label показывает текст, LineEdit принимает ввод с клавиатуры, TextureRect выводит текстуру в UI-раскладке, а CanvasLayer удерживает HUD на экране.',
  },
  {
    id: 108,
    section: '01. Интерфейс (UI) и сцены',
    type: 'Порядок выполнения',
    kind: 'reorder',
    title: 'Подключение кнопки перехода на другую сцену через код',
    desc: 'Выстрой шаги в правильной последовательности, чтобы кнопка в меню открывала игровую сцену.',
    items: [
      'В обработчике _on_start_pressed() вызвать get_tree().change_scene_to_file("res://game.tscn")',
      'Получить ссылку на кнопку в скрипте через @onready var start_btn: Button = $VBoxContainer/StartButton',
      'Добавить узел Button в дерево UI-сцены',
      'В методе _ready() подписаться на сигнал нажатия: start_btn.pressed.connect(_on_start_pressed)',
    ],
    correct: [
      'Добавить узел Button в дерево UI-сцены',
      'Получить ссылку на кнопку в скрипте через @onready var start_btn: Button = $VBoxContainer/StartButton',
      'В методе _ready() подписаться на сигнал нажатия: start_btn.pressed.connect(_on_start_pressed)',
      'В обработчике _on_start_pressed() вызвать get_tree().change_scene_to_file("res://game.tscn")',
    ],
    explanation:
      'Сначала узел добавляется в сцену, затем скрипт получает к нему ссылку через @onready, в _ready() подключает сигнал pressed, а функция-обработчик переключает сцену.',
  },

  // === 02. Персонаж, анимации и карта (8 вопросов: 109–116) ===
  {
    id: 109,
    section: '02. Персонаж, анимации и карта',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Построение 2D-карты из тайлов в Godot 4',
    desc: 'Какой современный узел в Godot 4 используют для рисования отдельных слоёв карты (пол, стены, декор) на основе набора тайлов TileSet с поддержкой коллизий?',
    options: [
      ['A', 'TileMapLayer'],
      ['B', 'GridContainer'],
      ['C', 'StaticBody3D'],
      ['D', 'ScrollContainer'],
    ],
    correct: 'A',
    explanation:
      'Начиная с Godot 4.3, каждый слой тайловой карты создаётся отдельным узлом TileMapLayer с привязанным ресурсом TileSet.',
  },
  {
    id: 110,
    section: '02. Персонаж, анимации и карта',
    type: 'Настройка Inspector',
    kind: 'selects',
    title: 'Настройка покадровой анимации персонажа',
    desc: 'Персонаж использует узел AnimatedSprite2D и должен бегать влево и вправо. Выбери верные параметры и методы.',
    fields: [
      {
        label: 'Ресурс со списком анимаций и кадров',
        options: ['SpriteFrames', 'StandardMaterial3D', 'BoxMesh', 'Theme'],
      },
      {
        label: 'Метод запуска анимации бега из кода',
        options: ['play("run")', 'instantiate()', 'queue_free()', 'move_and_slide()'],
      },
      {
        label: 'Свойство для отражения спрайта по горизонтали',
        options: ['flip_h', 'visible', 'z_index', 'disabled'],
      },
      {
        label: 'Свойство для запуска анимации сразу при старте сцены',
        options: ['Autoplay', 'One Shot', 'Top Level', 'Monitoring'],
      },
    ],
    correct: ['SpriteFrames', 'play("run")', 'flip_h', 'Autoplay'],
    explanation:
      'SpriteFrames хранит наборы кадров, play("run") включает нужную анимацию, flip_h разворачивает спрайт по горизонтали, а Autoplay задаёт стартовую анимацию.',
  },
  {
    id: 111,
    section: '02. Персонаж, анимации и карта',
    type: 'Поиск ошибки в коде',
    kind: 'linepick',
    title: 'Ошибка в функции движения CharacterBody2D',
    desc: 'При запуске сцены персонажа Godot 4 выдаёт ошибку о неверном количестве аргументов функции. Выбери проблемную строку.',
    code: [
      'extends CharacterBody2D',
      '@export var speed: float = 250.0',
      '',
      'func _physics_process(delta):',
      '    var dir = Input.get_vector("left", "right", "up", "down")',
      '    velocity = dir * speed',
      '    move_and_slide(velocity)',
    ],
    context: 'Вспомни синтаксис вызова move_and_slide в Godot 4.',
    correct: 7,
    explanation:
      'В Godot 4 метод move_and_slide() вызывается без аргументов и автоматически использует встроенное свойство velocity.',
  },
  {
    id: 112,
    section: '02. Персонаж, анимации и карта',
    type: 'Множественный выбор',
    kind: 'multi',
    title: 'Слои и маски столкновений (Collision Layer & Mask)',
    desc: 'Отметь ВСЕ верные утверждения о настройке физики столкновений в Godot.',
    options: [
      ['A', 'Collision Layer определяет, на каком слое (к какой категории) находится сам объект'],
      ['B', 'Collision Mask определяет, с объектами каких слоёв этот узел будет сталкиваться или пересекаться'],
      ['C', 'Если у игрока и стены отключены все биты Layer и Mask, они всё равно столкнутся'],
      ['D', 'У одного физического узла можно включить сразу несколько слоёв в Mask'],
      ['E', 'Чтобы предмет-триггер не толкал игрока физически, его делают Area2D, а не StaticBody2D'],
    ],
    correct: ['A', 'B', 'D', 'E'],
    explanation:
      'Layer задаёт принадлежность самого объекта, Mask — какие слои он ищет. Для взаимодействия хотя бы один объект должен видеть слой другого, а для нематериального подбора используется Area2D.',
  },
  {
    id: 113,
    section: '02. Персонаж, анимации и карта',
    type: 'Выбор узла',
    kind: 'node_pick',
    title: 'Узел для анимации спрайта по кадрам',
    desc: 'Какой 2D-узел предназначен для воспроизведения последовательности кадров анимации (ходьба, прыжок, покой) из ресурса SpriteFrames?',
    nodes: [
      { name: 'AnimatedSprite2D', nodeType: 'AnimatedSprite2D' },
      { name: 'Sprite2D', nodeType: 'Sprite2D' },
      { name: 'CollisionShape2D', nodeType: 'CollisionShape2D' },
      { name: 'Area2D', nodeType: 'Area2D' },
    ],
    correct: 'AnimatedSprite2D',
    explanation:
      'AnimatedSprite2D позволяет задать именованные анимации (idle, run, jump) с отдельными кадрами и частотой FPS прямо в редакторе.',
  },
  {
    id: 114,
    section: '02. Персонаж, анимации и карта',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Зачем нужен атрибут @onready при ссылке на дочерний узел?',
    desc: 'Почему переменную-ссылку на дочерний узел принято объявлять как @onready var anim = $AnimatedSprite2D, а не просто var anim = $AnimatedSprite2D?',
    options: [
      ['A', 'Без @onready поиск узла выполняется до добавления в дерево сцены, когда дочерние узлы ещё не готовы и вернётся null'],
      ['B', 'Атрибут @onready делает переменную видимой в панели Inspector'],
      ['C', 'Без @onready узел нельзя удалить через queue_free()'],
      ['D', 'Атрибут @onready автоматически включает физику у дочернего узла'],
    ],
    correct: 'A',
    explanation:
      '@onready откладывает вычисление $AnimatedSprite2D до момента вызова _ready(), когда вся иерархия сцены уже построена.',
  },
  {
    id: 115,
    section: '02. Персонаж, анимации и карта',
    type: 'Сопоставление',
    kind: 'match',
    title: 'Методы класса Input для управления персонажем',
    desc: 'Сопоставь каждый метод опроса ввода с его поведением в игре.',
    pairs: [
      ['Input.is_action_pressed()', 'Возвращает true каждый кадр, пока кнопка удерживается'],
      ['Input.is_action_just_pressed()', 'Срабатывает один раз в момент первого нажатия кнопки'],
      ['Input.get_axis()', 'Возвращает число от -1.0 до 1.0 для пары противоположных кнопок'],
      ['Input.get_vector()', 'Возвращает нормализованный Vector2 для движения по 4 направлениям'],
    ],
    matchOptions: [
      'Возвращает нормализованный Vector2 для движения по 4 направлениям',
      'Срабатывает один раз в момент первого нажатия кнопки',
      'Возвращает true каждый кадр, пока кнопка удерживается',
      'Возвращает число от -1.0 до 1.0 для пары противоположных кнопок',
    ],
    correct: [
      'Возвращает true каждый кадр, пока кнопка удерживается',
      'Срабатывает один раз в момент первого нажатия кнопки',
      'Возвращает число от -1.0 до 1.0 для пары противоположных кнопок',
      'Возвращает нормализованный Vector2 для движения по 4 направлениям',
    ],
    explanation:
      'is_action_just_pressed используют для прыжка/взаимодействия, is_action_pressed — для удержания, get_axis — для одной оси, а get_vector — для ровного 2D-вектора без ускорения по диагонали.',
  },
  {
    id: 116,
    section: '02. Персонаж, анимации и карта',
    type: 'Дерево сцены',
    kind: 'tree',
    title: 'Иерархия игровой сцены с анимированным персонажем',
    desc: 'Построй вложенность игровой сцены: корневой узел мира, управляемый персонаж и два обязательных компонента внутри персонажа.',
    context: 'Визуал персонажа и его форма столкновения должны быть дочерними узлами CharacterBody2D.',
    pool: ['CollisionShape2D', 'Node2D (World)', 'CharacterBody2D (Player)', 'AnimatedSprite2D'],
    slots: [
      'ROOT (сцена мира)',
      'CHILD (управляемый персонаж)',
      'CHILD персонажа (компонент 1)',
      'CHILD персонажа (компонент 2)',
    ],
    correct: {
      root: 'Node2D (World)',
      second: 'CharacterBody2D (Player)',
      unorderedTail: ['AnimatedSprite2D', 'CollisionShape2D'],
    },
    explanation:
      'В корне сцены находится мир (Node2D), в нём — тело персонажа (CharacterBody2D), а AnimatedSprite2D и CollisionShape2D лежат внутри персонажа.',
  },

  // === 03. Инвентарь, ресурсы и сигналы (9 вопросов: 117–125) ===
  {
    id: 117,
    section: '03. Инвентарь, ресурсы и сигналы',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Зачем описывать предметы инвентаря через класс Resource?',
    desc: 'Вместо хранения данных каждого предмета в отдельных скриптах сцен разработчик создаёт скрипт extends Resource с полями названия, иконки и описания. В чём главное преимущество такого подхода?',
    options: [
      ['A', 'Можно создавать отдельные .tres-файлы для каждого предмета в Inspector и удобно передавать их между сценами и UI инвентаря'],
      ['B', 'Узлы Resource автоматически рисуются на экране без Sprite2D и TextureRect'],
      ['C', 'Resource сам по себе отправляет сетевые пакеты на сервер'],
      ['D', 'От класса Resource обязаны наследоваться все физические тела в Godot'],
    ],
    correct: 'A',
    explanation:
      'Пользовательский Resource отделяет данные предмета от его визуального представления и позволяет создавать новые предметы как лёгкие .tres-ассеты.',
  },
  {
    id: 118,
    section: '03. Инвентарь, ресурсы и сигналы',
    type: 'Настройка кода',
    kind: 'selects',
    title: 'Объявление пользовательского ресурса предмета',
    desc: 'Выбери правильные элементы GDScript, чтобы создать свой тип данных ItemData и редактировать его в Inspector.',
    fields: [
      {
        label: 'От какого базового класса наследуется скрипт данных',
        options: ['Resource', 'Node2D', 'Control', 'Area2D'],
      },
      {
        label: 'Ключевое слово, чтобы зарегистрировать имя ItemData во всём проекте',
        options: ['class_name', 'extends', 'signal', 'enum'],
      },
      {
        label: 'Аннотация, выводящая свойство (имя, иконка) в Inspector',
        options: ['@export', '@onready', '@rpc', '@warning_ignore'],
      },
      {
        label: 'Стандартное расширение текстового файла ресурса в Godot',
        options: ['.tres', '.tscn', '.gd', '.cfg'],
      },
    ],
    correct: ['Resource', 'class_name', '@export', '.tres'],
    explanation:
      'Скрипт extends Resource с class_name ItemData и полями @export позволяет создавать и настраивать файлы предметов с расширением .tres.',
  },
  {
    id: 119,
    section: '03. Инвентарь, ресурсы и сигналы',
    type: 'Множественный выбор',
    kind: 'multi',
    title: 'Работа с кастомными сигналами (signal)',
    desc: 'Отметь ВСЕ верные утверждения о пользовательских сигналах в GDScript 4.',
    options: [
      ['A', 'Сигнал объявляется в верхней части скрипта: signal item_added(item)'],
      ['B', 'Вместе с сигналом можно передавать аргументы (числа, строки, ресурсы)'],
      ['C', 'Для запуска сигнала в GDScript 4 используется метод .emit(...)'],
      ['D', 'Источник сигнала обязан хранить прямую ссылку на все узлы, которые на него подпишутся'],
      ['E', 'Сигналы помогают отделить игровую логику (подбор, инвентарь) от отрисовки UI'],
    ],
    correct: ['A', 'B', 'C', 'E'],
    explanation:
      'Сигналы обеспечивают слабую связанность: источник просто вызывает .emit(...), не зная, какие узлы и скрипты на него подписаны.',
  },
  {
    id: 120,
    section: '03. Инвентарь, ресурсы и сигналы',
    type: 'Поиск ошибки в коде',
    kind: 'linepick',
    title: 'Не срабатывает отправка кастомного сигнала в GDScript 4',
    desc: 'При касании предмета игроком скрипт должен отправить собственный сигнал collected с данными предмета и удалить объект. Найди строку с синтаксической ошибкой.',
    code: [
      'extends Area2D',
      'signal collected(item: Resource)',
      '@export var item_data: Resource',
      '',
      'func _on_body_entered(body):',
      '    if body.is_in_group("player"):',
      '        collected(item_data)',
      '        queue_free()',
    ],
    context: 'Вспомни, как в GDScript 4 вызывается отправка сигнала.',
    correct: 7,
    explanation:
      'Сигнал нельзя вызывать как обычную функцию collected(item_data). В GDScript 4 нужно писать collected.emit(item_data).',
  },
  {
    id: 121,
    section: '03. Инвентарь, ресурсы и сигналы',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Коллекция «ключ → значение» в GDScript',
    desc: 'Тебе нужно хранить количество ресурсов по их строковому идентификатору (например, "wood": 12, "stone": 5) и быстро обновлять счётчик по имени ресурса. Какая встроенная структура данных подходит лучше всего?',
    options: [
      ['A', 'Dictionary (словарь)'],
      ['B', 'Vector2'],
      ['C', 'PackedScene'],
      ['D', 'CollisionShape2D'],
    ],
    correct: 'A',
    explanation:
      'Dictionary хранит пары «ключ → значение», что идеально подходит для подсчёта ресурсов или характеристик по строковым ключам.',
  },
  {
    id: 122,
    section: '03. Инвентарь, ресурсы и сигналы',
    type: 'Порядок выполнения',
    kind: 'reorder',
    title: 'Цепочка событий при подборе предмета в инвентарь',
    desc: 'Расположи этапы в хронологическом порядке — от касания предмета игроком до обновления иконки в интерфейсе.',
    items: [
      'UI-панель инвентаря получает сигнал обновления и перерисовывает иконки слотов',
      'Предмет отправляет сигнал collected.emit(item_data) и удаляется через queue_free()',
      'Персонаж входит в зону Area2D предмета и срабатывает сигнал body_entered',
      'Скрипт инвентаря добавляет item_data в массив слотов и вызывает inventory_changed.emit()',
    ],
    correct: [
      'Персонаж входит в зону Area2D предмета и срабатывает сигнал body_entered',
      'Предмет отправляет сигнал collected.emit(item_data) и удаляется через queue_free()',
      'Скрипт инвентаря добавляет item_data в массив слотов и вызывает inventory_changed.emit()',
      'UI-панель инвентаря получает сигнал обновления и перерисовывает иконки слотов',
    ],
    explanation:
      'Физическое пересечение (body_entered) запускает передачу ресурса через сигнал в инвентарь, который обновляет данные и оповещает UI.',
  },
  {
    id: 123,
    section: '03. Инвентарь, ресурсы и сигналы',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Оптимизация кода: одна сцена вместо десятков копий',
    desc: 'В игре 25 разных предметов для подбора (зелья, ключи, монеты, артефакты) с одинаковой механикой подбора. Как правильно организовать их в проекте?',
    options: [
      ['A', 'Создать одну общую сцену подбираемого предмета с @export var item: ItemData и менять ресурс у экземпляров'],
      ['B', 'Скопировать сцену и скрипт 25 раз и в каждом файле переписать текст подбора'],
      ['C', 'Сделать все 25 предметов дочерними узлами камеры игрока и просто включать им visible'],
      ['D', 'Прописать координаты всех 25 предметов в бесконечном цикле внутри _init()'],
    ],
    correct: 'A',
    explanation:
      'Единая шаблонная сцена + @export Resource избавляет от дублирования кода: все изменения логики подбора делаются в одном файле.',
  },
  {
    id: 124,
    section: '03. Инвентарь, ресурсы и сигналы',
    type: 'Сопоставление',
    kind: 'match',
    title: 'Инструменты оптимизации и архитектуры в GDScript',
    desc: 'Сопоставь конструкцию языка с её точным назначением.',
    pairs: [
      ['@export', 'Делает свойство редактируемым прямо в панели Inspector'],
      ['class_name', 'Регистрирует собственный тип класса глобально в проекте'],
      ['preload()', 'Загружает сцену или ресурс в память на этапе загрузки скрипта'],
      ['signal', 'Объявляет событие, на которое могут подписываться другие узлы'],
    ],
    matchOptions: [
      'Объявляет событие, на которое могут подписываться другие узлы',
      'Регистрирует собственный тип класса глобально в проекте',
      'Делает свойство редактируемым прямо в панели Inspector',
      'Загружает сцену или ресурс в память на этапе загрузки скрипта',
    ],
    correct: [
      'Делает свойство редактируемым прямо в панели Inspector',
      'Регистрирует собственный тип класса глобально в проекте',
      'Загружает сцену или ресурс в память на этапе загрузки скрипта',
      'Объявляет событие, на которое могут подписываться другие узлы',
    ],
    explanation:
      '@export открывает поле в редакторе, class_name даёт имя типу, preload() заранее подгружает ресурс, а signal объявляет событие.',
  },
  {
    id: 125,
    section: '03. Инвентарь, ресурсы и сигналы',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Фильтрация объекта при столкновении',
    desc: 'В обработчике _on_body_entered(body) ловушка или предмет должен реагировать только на игрока, а не на пробегающих мимо врагов. Какая проверка является надёжной практикой?',
    options: [
      ['A', 'Проверить группу через body.is_in_group("player") или класс через body is Player (плюс настроить Collision Mask)'],
      ['B', 'Сравнивать количество дочерних узлов у body'],
      ['C', 'Загружать сцену игрока заново и сравнивать пути файлов'],
      ['D', 'Проверять нажатие пробела вместо проверки параметра body'],
    ],
    correct: 'A',
    explanation:
      'Использование групп (is_in_group), типизации (is Player) и масок коллизий гарантирует, что триггер сработает только на нужный тип объекта.',
  },

  // === 04. Мобильные механики и сохранения (8 вопросов: 126–133) ===
  {
    id: 126,
    section: '04. Мобильные механики и сохранения',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Масштабирование мобильной игры под разные экраны',
    desc: 'У смартфонов разные разрешения и соотношения сторон. Какой режим Stretch Mode в Project Settings → Display → Window рекомендуется использовать для 2D-игры и интерфейса?',
    options: [
      ['A', 'canvas_items (в сочетании с подходящим Aspect, например keep или expand)'],
      ['B', 'disabled, чтобы интерфейс всегда оставался в пикселях исходного монитора'],
      ['C', 'Отключить поддержку Portrait/Landscape и запретить изменение размеров CanvasLayer'],
      ['D', 'Увеличить масштаб камеры вручную до 10.0 в _ready()'],
    ],
    correct: 'A',
    explanation:
      'Режим canvas_items масштабирует 2D-графику и UI под размер экрана устройства с сохранением векторной чёткости шрифтов и фигур.',
  },
  {
    id: 127,
    section: '04. Мобильные механики и сохранения',
    type: 'Настройка Inspector',
    kind: 'selects',
    title: 'Локальное сохранение прогресса игры',
    desc: 'Мобильный кликер должен сохранять количество монет и уровень улучшений между запусками на телефоне. Выбери верные компоненты.',
    fields: [
      {
        label: 'Виртуальный путь к папке данных с правами на запись',
        options: ['user://', 'res://', 'http://', 'tmp://'],
      },
      {
        label: 'Удобный встроенный класс для секций «ключ-значение»',
        options: ['ConfigFile', 'TileSet', 'WorldEnvironment', 'AudioStream'],
      },
      {
        label: 'Метод ConfigFile для записи данных в файл на диске',
        options: ['save()', 'instantiate()', 'move_and_slide()', 'emit()'],
      },
      {
        label: 'Формат для сериализации сложных словарей/массивов в строку',
        options: ['JSON', 'PNG', 'WAV', 'OBJ'],
      },
    ],
    correct: ['user://', 'ConfigFile', 'save()', 'JSON'],
    explanation:
      'На устройствах запись разрешена только в user://. Класс ConfigFile сохраняет данные методом save(), а для произвольных структур применяют JSON.',
  },
  {
    id: 128,
    section: '04. Мобильные механики и сохранения',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Кнопка для сенсорного экрана с мультитачем',
    desc: 'Какой специальный 2D-узел Godot создан для сенсорных экранных кнопок (поддерживает касания пальцем и мультитач в 2D-мире)?',
    options: [
      ['A', 'TouchScreenButton'],
      ['B', 'CollisionShape2D'],
      ['C', 'NavigationAgent2D'],
      ['D', 'SubViewport'],
    ],
    correct: 'A',
    explanation:
      'TouchScreenButton реагирует на сенсорные касания (в том числе одновременные) и может эмулировать действия Input Map.',
  },
  {
    id: 129,
    section: '04. Мобильные механики и сохранения',
    type: 'Множественный выбор',
    kind: 'multi',
    title: 'Состояния игры через enum и match',
    desc: 'В игре объявлены состояния: enum GameState { MENU, PLAYING, SHOP, PAUSED }. Отметь ВСЕ реальные плюсы такого подхода.',
    options: [
      ['A', 'Исключает путаницу с десятком противоречивых логических флагов вроде is_shop и is_paused'],
      ['B', 'В любой момент времени игра находится ровно в одном понятном состоянии'],
      ['C', 'Удобно разделять поведение через оператор match state:'],
      ['D', 'Повышает читаемость кода и даёт автодополнение значений в редакторе'],
      ['E', 'Автоматически компилирует игру в формат APK для Android'],
    ],
    correct: ['A', 'B', 'C', 'D'],
    explanation:
      'Перечисления enum + match формируют простую машину состояний, предотвращая несогласованные комбинации булевых флагов.',
  },
  {
    id: 130,
    section: '04. Мобильные механики и сохранения',
    type: 'Поиск ошибки в коде',
    kind: 'linepick',
    title: 'Сохранение не работает после сборки на смартфон',
    desc: 'В редакторе прогресс сохранялся, но после экспорта на телефон файл сохранения перестал создаваться и обновляться. Укажи проблемную строку.',
    code: [
      'extends Node',
      'const SAVE_PATH = "res://save.cfg"',
      '',
      'func save_score(score: int):',
      '    var cfg = ConfigFile.new()',
      '    cfg.set_value("player", "score", score)',
      '    cfg.save(SAVE_PATH)',
    ],
    context: 'Обрати внимание на префикс пути файла сохранения.',
    correct: 2,
    explanation:
      'Папка res:// внутри собранного приложения (.pck / APK) доступна только для чтения. Сохранения должны записываться в "user://save.cfg".',
  },
  {
    id: 131,
    section: '04. Мобильные механики и сохранения',
    type: 'Порядок выполнения',
    kind: 'reorder',
    title: 'Настройка пассивного дохода в кликере через Timer',
    desc: 'Выстрой шаги настройки циклического таймера, который каждую секунду начисляет игроку монеты.',
    items: [
      'В обработчике _on_income_timer_timeout() увеличить монеты и обновить текст на Label',
      'Добавить узел Timer и выставить Wait Time = 1.0 сек',
      'Подключить сигнал timeout узла Timer к скрипту игры',
      'Включить Autostart = true и убедиться, что флаг One Shot выключен',
    ],
    correct: [
      'Добавить узел Timer и выставить Wait Time = 1.0 сек',
      'Включить Autostart = true и убедиться, что флаг One Shot выключен',
      'Подключить сигнал timeout узла Timer к скрипту игры',
      'В обработчике _on_income_timer_timeout() увеличить монеты и обновить текст на Label',
    ],
    explanation:
      'Для регулярного повторения каждую секунду задают Wait Time = 1.0, включают Autostart с выключенным One Shot и обрабатывают сигнал timeout.',
  },
  {
    id: 132,
    section: '04. Мобильные механики и сохранения',
    type: 'Сопоставление',
    kind: 'match',
    title: 'Инструменты для мобильной игры с сохранениями',
    desc: 'Сопоставь каждый элемент Godot с задачей, которую он решает.',
    pairs: [
      ['user://', 'Постоянный каталог для пользовательских сохранений на устройстве'],
      ['create_tween()', 'Плавная анимация размера кнопки или всплывающего текста без AnimationPlayer'],
      ['ConfigFile', 'Чтение и запись параметров игры по секциям и ключам'],
      ['One Shot (у Timer)', 'Флаг, останавливающий таймер после первого срабатывания'],
    ],
    matchOptions: [
      'Флаг, останавливающий таймер после первого срабатывания',
      'Чтение и запись параметров игры по секциям и ключам',
      'Постоянный каталог для пользовательских сохранений на устройстве',
      'Плавная анимация размера кнопки или всплывающего текста без AnimationPlayer',
    ],
    correct: [
      'Постоянный каталог для пользовательских сохранений на устройстве',
      'Плавная анимация размера кнопки или всплывающего текста без AnimationPlayer',
      'Чтение и запись параметров игры по секциям и ключам',
      'Флаг, останавливающий таймер после первого срабатывания',
    ],
    explanation:
      'user:// хранит сохранения, create_tween() делает отзывчивые UI-анимации, ConfigFile записывает пары ключ-значение, а One Shot делает таймер одноразовым.',
  },
  {
    id: 133,
    section: '04. Мобильные механики и сохранения',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Подготовка к экспорту проекта на Android',
    desc: 'Игра готова к тестированию на смартфоне Android. Что обязательно требуется для сборки APK-файла из Godot?',
    options: [
      ['A', 'Установить Export Templates для своей версии Godot, настроить пути к Android SDK / Debug Keystore и добавить пресет Android в Project → Export'],
      ['B', 'Просто переименовать файл project.godot в game.apk'],
      ['C', 'Удалить все скрипты GDScript, потому что Android поддерживает только 3D-сцены'],
      ['D', 'Отключить все сигналы и перевести проект в режим Compatibility через браузер без экспорта'],
    ],
    correct: 'A',
    explanation:
      'Для сборки APK в Godot необходимы Export Templates, установленный Android SDK, ключ подписи (debug.keystore) и настроенный пресет экспорта Android.',
  },

  // === 05. Сетевая игра (Multiplayer) (8 вопросов: 134–141) ===
  {
    id: 134,
    section: '05. Сетевая игра (Multiplayer)',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Выбор сетевого пира для хоста и клиента',
    desc: 'Какой встроенный класс в Godot 4 чаще всего применяют для быстрого создания сервера (хоста) и подключения клиентов поверх UDP в локальной сети или интернете?',
    options: [
      ['A', 'ENetMultiplayerPeer'],
      ['B', 'HTTPRequest'],
      ['C', 'AnimationTree'],
      ['D', 'ResourceLoader'],
    ],
    correct: 'A',
    explanation:
      'ENetMultiplayerPeer реализует высокоуровневый мультиплеер Godot поверх надёжного/быстрого UDP с методами create_server() и create_client().',
  },
  {
    id: 135,
    section: '05. Сетевая игра (Multiplayer)',
    type: 'Настройка кода',
    kind: 'selects',
    title: 'Инициализация сервера и клиента в сети',
    desc: 'Выбери правильные вызовы для запуска хоста и подключения игрока через ENetMultiplayerPeer.',
    fields: [
      {
        label: 'Создать сервер на порту 7777',
        options: [
          'peer.create_server(7777)',
          'peer.create_client(7777)',
          'peer.instantiate(7777)',
          'peer.listen_rpc(7777)',
        ],
      },
      {
        label: 'Подключиться к серверу на этом же ПК',
        options: [
          'peer.create_client("127.0.0.1", 7777)',
          'peer.create_server("127.0.0.1", 7777)',
          'peer.connect_local(7777)',
          'peer.open("user://7777")',
        ],
      },
      {
        label: 'Активировать созданный peer в сцене',
        options: [
          'multiplayer.multiplayer_peer = peer',
          'get_tree().network = peer',
          'Engine.peer = peer',
          'Input.multiplayer_peer = peer',
        ],
      },
      {
        label: 'Какой peer ID всегда закреплён за сервером (хостом)',
        options: ['1', '0', '-1', '9999'],
      },
    ],
    correct: [
      'peer.create_server(7777)',
      'peer.create_client("127.0.0.1", 7777)',
      'multiplayer.multiplayer_peer = peer',
      '1',
    ],
    explanation:
      'Сервер запускается через create_server(port) с ID = 1, клиент подключается через create_client(ip, port), после чего peer назначается свойству multiplayer.multiplayer_peer.',
  },
  {
    id: 136,
    section: '05. Сетевая игра (Multiplayer)',
    type: 'Множественный выбор',
    kind: 'multi',
    title: 'Разграничение управления (Multiplayer Authority)',
    desc: 'В одной сцене находятся персонажи нескольких подключённых игроков. Что нужно сделать, чтобы клавиши управления двигали только СВОЕГО персонажа? Отметь ВСЕ верные шаги.',
    options: [
      ['A', 'Назначить владельца узла игрока по его сетевому ID через set_multiplayer_authority(id)'],
      ['B', 'В начале _physics_process проверять: if not is_multiplayer_authority(): return'],
      ['C', 'Включать ввод или камеру только для экземпляра, у которого is_multiplayer_authority() == true'],
      ['D', 'Удалить персонажей других игроков через queue_free() на своём экране'],
      ['E', 'Убедиться, что сетевой ID назначается до/при входе узла в дерево (например, в _enter_tree)'],
    ],
    correct: ['A', 'B', 'C', 'E'],
    explanation:
      'set_multiplayer_authority(peer_id) закрепляет персонажа за конкретным игроком, а проверка is_multiplayer_authority() не даёт чужим клиентам читать свой локальный ввод за другого игрока.',
  },
  {
    id: 137,
    section: '05. Сетевая игра (Multiplayer)',
    type: 'Сопоставление',
    kind: 'match',
    title: 'Узлы и механизмы мультиплеера в Godot 4',
    desc: 'Соедини инструмент сетевого API с его функцией.',
    pairs: [
      ['@rpc', 'Аннотация, позволяющая вызывать функцию у других игроков по сети'],
      ['MultiplayerSpawner', 'Автоматически создаёт и удаляет объекты у подключённых клиентов'],
      ['MultiplayerSynchronizer', 'Синхронизирует выбранные свойства (позиция, поворот, анимация) по сети'],
      ['peer_connected', 'Сигнал, уведомляющий о подключении нового игрока с его ID'],
    ],
    matchOptions: [
      'Синхронизирует выбранные свойства (позиция, поворот, анимация) по сети',
      'Сигнал, уведомляющий о подключении нового игрока с его ID',
      'Аннотация, позволяющая вызывать функцию у других игроков по сети',
      'Автоматически создаёт и удаляет объекты у подключённых клиентов',
    ],
    correct: [
      'Аннотация, позволяющая вызывать функцию у других игроков по сети',
      'Автоматически создаёт и удаляет объекты у подключённых клиентов',
      'Синхронизирует выбранные свойства (позиция, поворот, анимация) по сети',
      'Сигнал, уведомляющий о подключении нового игрока с его ID',
    ],
    explanation:
      'peer_connected сообщает о новом игроке, MultiplayerSpawner реплицирует появление/удаление сцен, MultiplayerSynchronizer передаёт свойства, а @rpc вызывает удалённые методы.',
  },
  {
    id: 138,
    section: '05. Сетевая игра (Multiplayer)',
    type: 'Поиск ошибки в коде',
    kind: 'linepick',
    title: 'Почему клиент не может управлять своим персонажем?',
    desc: 'При подключении клиента на сервере спавнятся два персонажа (имена узлов равны их peer ID: "1" и "23841"). Хост может двигать оба объекта, а клиент вообще не может двигать своего. Найди ошибочную строку.',
    code: [
      'extends CharacterBody2D',
      '',
      'func _enter_tree():',
      '    set_multiplayer_authority(1)',
      '',
      'func _physics_process(delta):',
      '    if not is_multiplayer_authority():',
      '        return',
      '    velocity = Input.get_vector("left", "right", "up", "down") * 200',
      '    move_and_slide()',
    ],
    context: 'Посмотри, кто именно назначается владельцем в _enter_tree().',
    correct: 4,
    explanation:
      'В строке 4 владелец жёстко задан как 1 (хост). Нужно назначать владельцем ID из имени узла: set_multiplayer_authority(str(name).to_int()).',
  },
  {
    id: 139,
    section: '05. Сетевая игра (Multiplayer)',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Настройка параметров аннотации @rpc',
    desc: 'Игрок стреляет или нажимает кнопку, и метод spawn_effect() должен гарантированно выполниться как у всех удалённых участников, так и локально у вызывающего игрока, независимо от того, кто вызвал его (клиент или хост). Какая запись верна?',
    options: [
      ['A', '@rpc("any_peer", "call_local", "reliable")'],
      ['B', '@rpc("authority", "call_remote", "unreliable")'],
      ['C', '@export("call_local")'],
      ['D', '@onready("any_peer")'],
    ],
    correct: 'A',
    explanation:
      '"any_peer" разрешает вызов любому пиру, "call_local" запускает метод и на вызывающей стороне, а "reliable" гарантирует доставку вызова.',
  },
  {
    id: 140,
    section: '05. Сетевая игра (Multiplayer)',
    type: 'Порядок выполнения',
    kind: 'reorder',
    title: 'Последовательность подключения хоста и клиента',
    desc: 'Расставь этапы запуска сетевой сессии от создания сервера до появления персонажа клиента.',
    items: [
      'Клиент создаёт ENetMultiplayerPeer и вызывает peer.create_client(ip, port)',
      'На сервере срабатывает сигнал multiplayer.peer_connected(id) и создаётся персонаж клиента',
      'Хост создаёт ENetMultiplayerPeer, вызывает peer.create_server(port) и задаёт multiplayer.multiplayer_peer',
      'Хост добавляет на уровень своего персонажа с ID = 1',
    ],
    correct: [
      'Хост создаёт ENetMultiplayerPeer, вызывает peer.create_server(port) и задаёт multiplayer.multiplayer_peer',
      'Хост добавляет на уровень своего персонажа с ID = 1',
      'Клиент создаёт ENetMultiplayerPeer и вызывает peer.create_client(ip, port)',
      'На сервере срабатывает сигнал multiplayer.peer_connected(id) и создаётся персонаж клиента',
    ],
    explanation:
      'Сначала сервер открывает порт и спавнит хоста, затем клиент подключается к этому порту, после чего сигнал peer_connected создаёт нового игрока.',
  },
  {
    id: 141,
    section: '05. Сетевая игра (Multiplayer)',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Зачем нужен список Auto Spawn List у MultiplayerSpawner?',
    desc: 'Когда хост добавляет нового игрока или снаряд через add_child(), у клиентов объект появляется автоматически только если его сцена добавлена в Auto Spawn List узла MultiplayerSpawner. Почему?',
    options: [
      ['A', 'Spawner знает, какие именно префабы разрешено реплицировать, и автоматически инстанцирует их у всех клиентов в указанный Spawn Path'],
      ['B', 'Без Auto Spawn List в игре не работают тени и материалы'],
      ['C', 'Auto Spawn List нужен только для сохранения игры в файл user://'],
      ['D', 'Он автоматически переводит проект из 2D в 3D'],
    ],
    correct: 'A',
    explanation:
      'MultiplayerSpawner отслеживает появление разрешённых сцен в родительском узле Spawn Path на сервере и синхронно создаёт их копии у клиентов.',
  },

  // === 06. Основы 3D и 3D-сцена (9 вопросов: 142–150) ===
  {
    id: 142,
    section: '06. Основы 3D и 3D-сцена',
    type: 'Выбор узла',
    kind: 'node_pick',
    title: 'Узел для отображения 3D-фигуры и модели',
    desc: 'Какой узел в 3D-сцене отображает геометрический меш (например, BoxMesh, SphereMesh или импортированную модель) с назначенным материалом?',
    nodes: [
      { name: 'MeshInstance3D', nodeType: 'MeshInstance3D' },
      { name: 'Node3D', nodeType: 'Node3D' },
      { name: 'Camera3D', nodeType: 'Camera3D' },
      { name: 'DirectionalLight3D', nodeType: 'DirectionalLight3D' },
    ],
    correct: 'MeshInstance3D',
    explanation:
      'MeshInstance3D — основной визуальный 3D-узел, принимающий ресурс Mesh (геометрию) и Material (внешний вид поверхности).',
  },
  {
    id: 143,
    section: '06. Основы 3D и 3D-сцена',
    type: 'Дерево сцены',
    kind: 'tree',
    title: 'Иерархия интерактивного 3D-куба',
    desc: 'Собери структуру 3D-сцены, в которой отдельный 3D-блок отображается на экране и реагирует на столкновения или клики мыши.',
    context: 'MeshInstance3D и CollisionShape3D должны лежать внутри физического узла StaticBody3D.',
    pool: ['StaticBody3D', 'MeshInstance3D', 'Node3D', 'CollisionShape3D'],
    slots: [
      'ROOT (корень 3D-сцены)',
      'CHILD (физическое тело блока)',
      'CHILD тела (визуальная геометрия)',
      'CHILD тела (форма коллизии 3D)',
    ],
    correct: {
      root: 'Node3D',
      second: 'StaticBody3D',
      unorderedTail: ['MeshInstance3D', 'CollisionShape3D'],
    },
    explanation:
      'Внутри корневого Node3D размещается StaticBody3D (для фиксации кликов и коллизий), а дочерними узлами тела выступают MeshInstance3D и CollisionShape3D.',
  },
  {
    id: 144,
    section: '06. Основы 3D и 3D-сцена',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Оси координат в 3D-пространстве Godot',
    desc: 'Ты размещаешь детали 3D-головоломки по осям Vector3(X, Y, Z). Какая ось в стандартной 3D-системе координат Godot направлена строго ВВЕРХ?',
    options: [
      ['A', 'Ось +Y (вверх), при этом +X направлена вправо, а -Z — вперёд от камеры'],
      ['B', 'Ось +Z (вверх), а ось Y всегда направлена на камеру'],
      ['C', 'Ось +X (вверх), а ось Y отвечает только за масштаб'],
      ['D', 'В 3D-сценах Godot используются только две оси X и Y'],
    ],
    correct: 'A',
    explanation:
      'В Godot используется правосторонняя система координат Y-up: +Y — вверх, +X — вправо, -Z — направление вперёд.',
  },
  {
    id: 145,
    section: '06. Основы 3D и 3D-сцена',
    type: 'Настройка Inspector',
    kind: 'selects',
    title: 'Настройка материала, текстуры и формы 3D-куба',
    desc: 'Нужно создать 3D-куб с цветной текстурой и настроенным отражением поверхности. Выбери нужные параметры.',
    fields: [
      {
        label: 'Тип геометрии (Mesh) для кубика',
        options: ['BoxMesh', 'RectangleShape2D', 'TileSet', 'SpriteFrames'],
      },
      {
        label: 'Базовый класс материала в 3D',
        options: ['StandardMaterial3D', 'StyleBoxFlat', 'CanvasItemMaterial', 'Theme'],
      },
      {
        label: 'Свойство StandardMaterial3D для основного цвета и текстуры',
        options: ['Albedo', 'Collision Layer', 'Anchors Preset', 'Wait Time'],
      },
      {
        label: 'Параметр материала, отвечающий за шероховатость (матовость/глянец)',
        options: ['Roughness', 'Gravity', 'Pitch Scale', 'Separation'],
      },
    ],
    correct: ['BoxMesh', 'StandardMaterial3D', 'Albedo', 'Roughness'],
    explanation:
      'BoxMesh создаёт 3D-куб, StandardMaterial3D задаёт физически корректный материал, Albedo хранит цвет и текстуру, а Roughness управляет матовостью.',
  },
  {
    id: 146,
    section: '06. Основы 3D и 3D-сцена',
    type: 'Множественный выбор',
    kind: 'multi',
    title: 'Камера, освещение и окружение в 3D-сцене',
    desc: 'Отметь ВСЕ верные утверждения о настройке видимости и света в 3D-сцене Godot.',
    options: [
      ['A', 'Без активного узла Camera3D в сцене игрок при запуске не увидит 3D-объекты'],
      ['B', 'У DirectionalLight3D на освещение сцены влияет угол поворота (направление лучей), а не координата position'],
      ['C', 'Узел WorldEnvironment позволяет настроить фон/небо, туман и эффекты постобработки (например, Glow)'],
      ['D', 'Свойство Projection у Camera3D позволяет переключаться между Perspective и Orthogonal'],
      ['E', 'Чтобы повернуть 3D-объект вокруг вертикальной оси, используют rotation.x, потому что Y в 3D не работает'],
    ],
    correct: ['A', 'B', 'C', 'D'],
    explanation:
      'Для рендера 3D-сцены нужна Camera3D, направленный свет DirectionalLight3D зависит только от угла наклона, а WorldEnvironment отвечает за окружение и постобработку.',
  },
  {
    id: 147,
    section: '06. Основы 3D и 3D-сцена',
    type: 'Поиск ошибки в коде',
    kind: 'linepick',
    title: '3D-куб поворачивается на неверный угол',
    desc: 'По клику грань 3D-головоломки должна повернуться ровно на прямой угол (90 градусов) вокруг оси Y, но объект каждый раз разворачивается на случайный странный угол. Найди строку с ошибкой.',
    code: [
      'extends Node3D',
      '',
      'func rotate_quarter_turn():',
      '    # Поворот ровно на 90 градусов вокруг оси Y',
      '    rotate_y(90)',
      '    print("Поворот выполнен")',
    ],
    context: 'Вспомни, в каких единицах измерения принимают угол методы rotate_x / rotate_y / rotate_z.',
    correct: 5,
    explanation:
      'Методы rotate_x / rotate_y / rotate_z работают в радианах, а не в градусах. Для поворота на 90° нужно написать rotate_y(deg_to_rad(90)) или rotate_y(PI / 2).',
  },
  {
    id: 148,
    section: '06. Основы 3D и 3D-сцена',
    type: 'Сопоставление',
    kind: 'match',
    title: 'Компоненты 3D-сцены и их назначение',
    desc: 'Сопоставь каждый 3D-узел или ресурс с его задачей в сцене.',
    pairs: [
      ['Camera3D', 'Определяет ракурс, угол обзора (FOV) и проекцию для игрока'],
      ['DirectionalLight3D', 'Создаёт параллельный солнечный свет и отбрасывает тени'],
      ['WorldEnvironment', 'Задаёт небо, рассеянный свет окружения, туман и Glow'],
      ['StandardMaterial3D', 'Управляет текстурой (Albedo), металличностью и блеском меша'],
    ],
    matchOptions: [
      'Управляет текстурой (Albedo), металличностью и блеском меша',
      'Задаёт небо, рассеянный свет окружения, туман и Glow',
      'Создаёт параллельный солнечный свет и отбрасывает тени',
      'Определяет ракурс, угол обзора (FOV) и проекцию для игрока',
    ],
    correct: [
      'Определяет ракурс, угол обзора (FOV) и проекцию для игрока',
      'Создаёт параллельный солнечный свет и отбрасывает тени',
      'Задаёт небо, рассеянный свет окружения, туман и Glow',
      'Управляет текстурой (Albedo), металличностью и блеском меша',
    ],
    explanation:
      'Camera3D снимает сцену, DirectionalLight3D освещает её, WorldEnvironment задаёт атмосферу и эффекты, а StandardMaterial3D определяет свойства поверхности.',
  },
  {
    id: 149,
    section: '06. Основы 3D и 3D-сцена',
    type: 'Выбор решения',
    kind: 'choice',
    title: 'Совмещение 3D-сцены и 2D-интерфейса на одном экране',
    desc: 'В 3D-головоломке нужно, чтобы в центре экрана вращался 3D-куб, а поверх него находились 2D-кнопки управления, таймер и счётчик ходов. Как правильно объединить 3D и 2D в одной сцене?',
    options: [
      ['A', 'В 3D-сцену (с корнем Node3D и Camera3D) добавить узел CanvasLayer и разместить внутри него 2D-интерфейс (Control)'],
      ['B', 'Создать отдельную 2D-игру и прикреплять каждую кнопку напрямую к Vector3 координатам света'],
      ['C', 'Поместить DirectionalLight3D внутрь VBoxContainer'],
      ['D', 'Отключить Camera3D, чтобы CanvasLayer смог отобразиться на экране'],
    ],
    correct: 'A',
    explanation:
      'Godot позволяет свободно размещать CanvasLayer с узлами Control внутри 3D-сцены: 2D-интерфейс будет отрисовываться чётко поверх 3D-картинки.',
  },
  {
    id: 150,
    section: '06. Основы 3D и 3D-сцена',
    type: 'Порядок выполнения',
    kind: 'reorder',
    title: 'Взаимодействие с 3D-головоломкой и обновление 2D HUD',
    desc: 'Выстрой порядок событий от нажатия игрока по 3D-объекту до обновления счётчика ходов в 2D-интерфейсе.',
    items: [
      'Скрипт 2D-интерфейса в CanvasLayer принимает сигнал и обновляет Label со счётом ходов',
      'У 3D-тела объекта срабатывает сигнал input_event при клике мышью или нажатии на экран',
      'Скрипт 3D-головоломки поворачивает нужную группу кубов вокруг оси',
      'После поворота 3D-сцена отправляет пользовательский сигнал move_made.emit()',
    ],
    correct: [
      'У 3D-тела объекта срабатывает сигнал input_event при клике мышью или нажатии на экран',
      'Скрипт 3D-головоломки поворачивает нужную группу кубов вокруг оси',
      'После поворота 3D-сцена отправляет пользовательский сигнал move_made.emit()',
      'Скрипт 2D-интерфейса в CanvasLayer принимает сигнал и обновляет Label со счётом ходов',
    ],
    explanation:
      'Клик ловится через input_event 3D-тела, выполняется поворот элементов головоломки, сигнал уведомляет 2D HUD, и Label показывает новое число ходов.',
  },
];

export const ALL_DEFAULT_QUESTIONS: Question[] = [
  ...QUESTIONS,
  ...FINAL_EXAM_QUESTIONS,
];

export type UserAnswerValue =
  | string
  | string[]
  | number
  | Record<number, string>;

export interface GradedQuestionResult {
  questionId: number;
  title: string;
  section: string;
  type: string;
  isCorrect: boolean;
  userAnswerFormatted: string;
  correctAnswerFormatted: string;
  explanation: string;
}

export interface SectionSummary {
  section: string;
  correct: number;
  total: number;
  percentage: number;
}

export interface TestGradeResult {
  score: number;
  total: number;
  percentage: number;
  gradeLabel: string;
  passed: boolean;
  sectionBreakdown: SectionSummary[];
  details: GradedQuestionResult[];
}

function formatTreeAnswer(slots: string[] | undefined, map: Record<number, string> | undefined): string {
  if (!map || !slots) return 'Нет ответа';
  return slots.map((s, idx) => `${s}: ${map[idx] || '—'}`).join(' | ');
}

function formatCorrectTree(q: Question): string {
  if (typeof q.correct !== 'object' || Array.isArray(q.correct)) return '';
  const c = q.correct;
  const parts: string[] = [`ROOT: ${c.root}`];
  if (c.second) parts.push(`CHILD: ${c.second}`);
  if (c.unorderedTail && c.unorderedTail.length > 0) {
    parts.push(`Дочерние: ${c.unorderedTail.join(', ')}`);
  }
  return parts.join(' → ');
}

export function gradeQuestion(q: Question, userAnswer: UserAnswerValue | undefined): GradedQuestionResult {
  let isCorrect = false;
  let userAnswerFormatted = 'Нет ответа';
  let correctAnswerFormatted = '';

  if (q.kind === 'choice') {
    const chosen = typeof userAnswer === 'string' ? userAnswer : '';
    const optMap = new Map(q.options || []);
    userAnswerFormatted = chosen ? `${chosen}) ${optMap.get(chosen) ?? chosen}` : 'Нет ответа';
    const corrKey = String(q.correct);
    correctAnswerFormatted = `${corrKey}) ${optMap.get(corrKey) ?? corrKey}`;
    isCorrect = chosen === corrKey;
  } else if (q.kind === 'node_pick') {
    const chosen = typeof userAnswer === 'string' ? userAnswer : '';
    userAnswerFormatted = chosen || 'Нет ответа';
    correctAnswerFormatted = String(q.correct);
    isCorrect = chosen === String(q.correct);
  } else if (q.kind === 'linepick') {
    const chosenLine = typeof userAnswer === 'number' ? userAnswer : 0;
    const codeLines = q.code || [];
    userAnswerFormatted = chosenLine
      ? `Строка ${chosenLine}: ${codeLines[chosenLine - 1]?.trim() || ''}`
      : 'Нет ответа';
    const corrLine = Number(q.correct);
    correctAnswerFormatted = `Строка ${corrLine}: ${codeLines[corrLine - 1]?.trim() || ''}`;
    isCorrect = chosenLine === corrLine;
  } else if (q.kind === 'multi') {
    const chosenArr = Array.isArray(userAnswer) ? [...userAnswer].sort() : [];
    const corrArr = Array.isArray(q.correct) ? [...q.correct].sort() : [];
    const optMap = new Map(q.options || []);
    userAnswerFormatted =
      chosenArr.length > 0
        ? chosenArr.map((k) => `${k}) ${optMap.get(k) ?? k}`).join('; ')
        : 'Нет ответа';
    correctAnswerFormatted = corrArr.map((k) => `${k}) ${optMap.get(k) ?? k}`).join('; ');
    isCorrect =
      chosenArr.length === corrArr.length && chosenArr.every((val, i) => val === corrArr[i]);
  } else if (q.kind === 'reorder') {
    const chosenArr = Array.isArray(userAnswer) ? userAnswer : [];
    const corrArr = Array.isArray(q.correct) ? q.correct : [];
    userAnswerFormatted =
      chosenArr.length > 0 ? chosenArr.map((s, i) => `${i + 1}. ${s.trim()}`).join(' → ') : 'Нет ответа';
    correctAnswerFormatted = corrArr.map((s, i) => `${i + 1}. ${s.trim()}`).join(' → ');
    isCorrect =
      chosenArr.length === corrArr.length && chosenArr.every((val, i) => val === corrArr[i]);
  } else if (q.kind === 'selects') {
    const chosenArr = Array.isArray(userAnswer) ? userAnswer : [];
    const corrArr = Array.isArray(q.correct) ? q.correct : [];
    const fields = q.fields || [];
    userAnswerFormatted =
      chosenArr.length > 0
        ? fields.map((f, i) => `${f.label}: ${chosenArr[i] || '—'}`).join(' | ')
        : 'Нет ответа';
    correctAnswerFormatted = fields.map((f, i) => `${f.label}: ${corrArr[i]}`).join(' | ');
    isCorrect =
      chosenArr.length === corrArr.length && chosenArr.every((val, i) => val === corrArr[i]);
  } else if (q.kind === 'match') {
    const chosenArr = Array.isArray(userAnswer) ? userAnswer : [];
    const corrArr = Array.isArray(q.correct) ? q.correct : [];
    const pairs = q.pairs || [];
    userAnswerFormatted =
      chosenArr.length > 0
        ? pairs.map((p, i) => `${p[0]} → ${chosenArr[i] || '—'}`).join(' | ')
        : 'Нет ответа';
    correctAnswerFormatted = pairs.map((p, i) => `${p[0]} → ${corrArr[i]}`).join(' | ');
    isCorrect =
      chosenArr.length === corrArr.length && chosenArr.every((val, i) => val === corrArr[i]);
  } else if (q.kind === 'tree') {
    const slotMap =
      userAnswer && typeof userAnswer === 'object' && !Array.isArray(userAnswer)
        ? (userAnswer as Record<number, string>)
        : undefined;
    userAnswerFormatted = formatTreeAnswer(q.slots, slotMap);
    correctAnswerFormatted = formatCorrectTree(q);

    if (slotMap && typeof q.correct === 'object' && !Array.isArray(q.correct)) {
      const c = q.correct;
      const slotsLen = q.slots?.length || 0;
      const slot0Match = slotMap[0] === c.root;
      if (c.second) {
        const slot1Match = slotMap[1] === c.second;
        const tailActual = [slotMap[2], slotMap[3]].filter(Boolean).sort();
        const tailExpected = [...(c.unorderedTail || [])].sort();
        isCorrect =
          slotsLen === 4 &&
          slot0Match &&
          slot1Match &&
          tailActual.length === tailExpected.length &&
          tailActual.every((v, i) => v === tailExpected[i]);
      } else if (c.unorderedTail) {
        const tailActual: string[] = [];
        for (let i = 1; i < slotsLen; i++) {
          if (slotMap[i]) tailActual.push(slotMap[i]);
        }
        tailActual.sort();
        const tailExpected = [...c.unorderedTail].sort();
        isCorrect =
          slot0Match &&
          tailActual.length === tailExpected.length &&
          tailActual.every((v, i) => v === tailExpected[i]);
      }
    }
  }

  return {
    questionId: q.id,
    title: q.title,
    section: q.section,
    type: q.type,
    isCorrect,
    userAnswerFormatted,
    correctAnswerFormatted,
    explanation: q.explanation,
  };
}

export function gradeTest(
  questions: Question[],
  answers: Record<number, UserAnswerValue>
): TestGradeResult {
  const details = questions.map((q) => gradeQuestion(q, answers[q.id]));
  const score = details.filter((d) => d.isCorrect).length;
  const total = questions.length;
  const percentage = total > 0 ? Math.round((score / total) * 100) : 0;

  let gradeLabel = 'Не зачтено';
  if (percentage >= 85) gradeLabel = 'Отлично (5)';
  else if (percentage >= 70) gradeLabel = 'Хорошо (4)';
  else if (percentage >= 50) gradeLabel = 'Удовлетворительно (3)';

  const sectionOrder = Array.from(new Set(questions.map((q) => q.section)));
  const sectionBreakdown: SectionSummary[] = sectionOrder.map((sec) => {
    const secItems = details.filter((d) => d.section === sec);
    const secCorrect = secItems.filter((d) => d.isCorrect).length;
    return {
      section: sec,
      correct: secCorrect,
      total: secItems.length,
      percentage: secItems.length > 0 ? Math.round((secCorrect / secItems.length) * 100) : 0,
    };
  });

  return {
    score,
    total,
    percentage,
    gradeLabel,
    passed: percentage >= 50,
    sectionBreakdown,
    details,
  };
}

export interface GradeThresholdInfo {
  grade: '5' | '4' | '3' | '2';
  title: string;
  percentRange: string;
  minScore: number;
  maxScore: number;
  passed: boolean;
}

export function getGradingThresholds(totalQuestions: number): GradeThresholdInfo[] {
  const total = Math.max(1, totalQuestions);
  const scorePct = (s: number) => Math.round((s / total) * 100);

  let min5 = total + 1;
  let min4 = total + 1;
  let min3 = total + 1;

  for (let s = 0; s <= total; s++) {
    const pct = scorePct(s);
    if (pct >= 85 && s < min5) min5 = s;
    if (pct >= 70 && s < min4) min4 = s;
    if (pct >= 50 && s < min3) min3 = s;
  }

  min5 = Math.min(total, min5);
  min4 = Math.min(min5, min4);
  min3 = Math.min(min4, min3);

  return [
    {
      grade: '5',
      title: 'Отлично (5)',
      percentRange: '85–100%',
      minScore: min5,
      maxScore: total,
      passed: true,
    },
    {
      grade: '4',
      title: 'Хорошо (4)',
      percentRange: '70–84%',
      minScore: min4,
      maxScore: Math.max(min4, min5 - 1),
      passed: true,
    },
    {
      grade: '3',
      title: 'Удовлетворительно (3)',
      percentRange: '50–69%',
      minScore: min3,
      maxScore: Math.max(min3, min4 - 1),
      passed: true,
    },
    {
      grade: '2',
      title: 'Не зачтено (2)',
      percentRange: '0–49%',
      minScore: 0,
      maxScore: Math.max(0, min3 - 1),
      passed: false,
    },
  ];
}

