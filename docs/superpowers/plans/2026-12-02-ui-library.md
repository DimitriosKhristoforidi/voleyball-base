# Библиотека интерфейса — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Все элементы интерфейса — в библиотеке `src/components/ui` с витриной `/ui`; свои поля времени и даты; исправленные свитч и модалки; плавные анимации.

**Architecture:** Новые компоненты выносятся из экранов в `src/components/ui`, экспортируются через `index.ts`; экраны переводятся на них без визуальных изменений. Логика полей времени/даты — чистые функции в `src/lib/timeField.ts` и `src/lib/dateField.ts` под vitest; поведение компонентов — vitest + Testing Library (jsdom). Анимации — CSS keyframes на `[data-state]` Radix. Браузерные проверки (анимация, свитч, reduced motion) — скрипт `scripts/ui-checks.mjs` на Playwright в мок-режиме.

**Tech Stack:** React 19, TS, Tailwind v4, Radix, vitest 2, @testing-library/react + jsdom (новое, dev), Playwright (предустановлен).

**Spec:** `docs/superpowers/specs/2026-12-02-ui-library-design.md`

## Global Constraints

- Без новых runtime-зависимостей; dev — только `@testing-library/react`, `@testing-library/dom`, `jsdom`.
- Экраны выглядят как сейчас, кроме исправлений из спеки (свитч, модалки, поля времени/даты, анимации).
- Зона нажатия ≥ 44px; переходы цвета 150 мс; модалки/шторки/меню 160–260 мс, `cubic-bezier(0.16, 1, 0.3, 1)`; `prefers-reduced-motion: reduce` → анимации выключены.
- Тап-кнопки меняют состояние сразу, без ожидания анимации.
- Значения полей: время `HH:MM`, дата `YYYY-MM-DD`; время вне сетки 15 минут не округляется и не переписывается.
- Частые времена: 18:00, 18:30, 19:00, 19:30, 20:00, 20:30, 21:00, 21:30. Минуты барабана: 00, 15, 30, 45. Полоска дат: 14 дней, «Сегодня», «Завтра», дальше «Пт 4». Календарь: понедельник первый, сетка 7×6.
- Витрина `/ui` только при `import.meta.env.DEV || import.meta.env.MODE === "mock"`; в `dist/` её кода нет.
- После каждой задачи: `pnpm test`, `pnpm typecheck`, `pnpm build` проходят.

## Review Focus

1. Сохранённое время 20:10: открыть поле → «Готово» без изменений → значение остаётся `20:10` (тест в Task 3).
2. Необязательное «Окончание»: «Очистить» → `""`, поле показывает плейсхолдер (тест в Task 3).
3. Календарь: декабрь → «вперёд» → январь следующего года; февраль високосного года — 29 дней (тест в Task 4).
4. После закрытия модалки с анимацией выхода оверлей не перехватывает клики (проверка в `ui-checks.mjs`, Task 1).
5. `prefers-reduced-motion` отключает анимации модалок (проверка в `ui-checks.mjs`, Task 1).

---

### Task 1: Анимации, модалки, свитч + браузерные проверки

**Files:**
- Create: `scripts/ui-checks.mjs`
- Modify: `src/styles/global.css`, `src/components/ui/dialog.tsx`, `sheet.tsx`, `alert-dialog.tsx`, `dropdown-menu.tsx`, `switch.tsx`

**Interfaces:**
- Produces: `node scripts/ui-checks.mjs` — запускает Vite в мок-режиме (как `screenshots.mjs`, своя группа процессов), печатает `PASS`/`FAIL <имя>` по каждой проверке, код выхода 1 при любом FAIL.
- CSS-утилиты: `.anim-dialog`, `.anim-sheet-bottom`, `.anim-sheet-right`, `.anim-sheet-left`, `.anim-popover`, `.anim-overlay` (каждая — вход на `[data-state=open]`, выход на `[data-state=closed]`), варианты `md:` для `anim-dialog`/`anim-sheet-right`. Старые `animate-*` удаляются.

- [ ] **Step 1: Проверки в `scripts/ui-checks.mjs`:**
  - `dialog-centered`: 1280×800, `/games`, клик «Новая игра», через 40 мс центр `[role=dialog]` по X в пределах ±40px от 640.
  - `dialog-exit-no-block`: закрыть Escape, через 400 мс `document.elementFromPoint(640,400)` не внутри overlay (у overlay нет `data-state` в DOM или он удалён).
  - `switch-visible`: тёмная тема, 390×844, `/games/game-today`, открыть шторку «Алексей Ким: подробнее»; `getComputedStyle` у `[role=switch][data-state=checked]` — `background-color` отличается от `background-color` у `body` и от белого.
  - `reduced-motion`: `reducedMotion: "reduce"`, открыть модалку на 1280; `animation-name` у `[role=dialog]` = `none`.
- [ ] **Step 2:** `node scripts/ui-checks.mjs` → FAIL `dialog-centered`, `switch-visible`, `reduced-motion`.
- [ ] **Step 3:** Keyframes анимируют только `opacity` + свойство `scale` (диалог) / `translate` (шторки снизу/справа/слева) — не `transform` вместе с центрированием. Выход — обратные keyframes на `[data-state=closed]`. Свитч: `data-[state=checked]:bg-money`, `data-[state=unchecked]:bg-border`, кружок `bg-white shadow`, `transition-[translate,background-color] duration-150`. `@media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation: none !important; transition: none !important; } }`.
- [ ] **Step 4:** `node scripts/ui-checks.mjs` → все PASS.
- [ ] **Step 5: Commit** `fix: centered dialog animation, visible switch, exit animations, reduced motion`

---

### Task 2: Ядро библиотеки

**Files:**
- Create в `src/components/ui/`: `IconButton.tsx`, `TapToggle.tsx`, `Pill.tsx`, `PillGroup.tsx`, `Segmented.tsx`, `Avatar.tsx`, `Banner.tsx`, `Card.tsx`, `ProgressBar.tsx`, `SearchField.tsx`, `ActionBar.tsx`, `Rating.tsx`, `index.ts`, `ui.test.tsx`
- Move: `src/components/common/{ListRow,ScreenHeader,EmptyState,LoadingState,ConfirmDialog}.tsx` → `src/components/ui/` (ListRow экспортирует только `ListRow` и `SectionTitle`; `Avatar` — свой файл; `RoundButton` заменяется `IconButton`). Импорты обновить; `src/components/common/` удалить.
- Modify: `package.json` (dev-зависимости), `vite.config.ts` (`test: { environment: "jsdom" }` только для `*.test.tsx` через `environmentMatchGlobs`)

**Interfaces (Produces):**
- `IconButton({ label: string; variant?: "secondary" | "primary" | "ghost"; size?: 44 | 52; onClick?; disabled?; children; className? })` — `aria-label`/`title` = `label`.
- `TapToggle({ label: string; pressed: boolean; tone: "accent" | "money"; onToggle(): void; disabled?: boolean; children })` — `aria-pressed`.
- `Pill({ active?: boolean; variant?: "filter" | "primary" | "secondary"; size?: "sm" | "md"; onClick?; disabled?; children })` — в `filter` выставляет `aria-pressed={active}`.
- `PillGroup<T extends string>({ value: T | null; options: { value: T; label: string }[]; onChange(v: T | null): void; allowEmpty?: boolean; disabled?: boolean; label: string })` — на `toggle-group`, `role=radiogroup` семантика Radix.
- `Segmented<T extends string>({ value: T; options: { value: T; label: string }[]; onChange(v: T): void; label: string })` — `role=tablist`, бегунок двигается `translate` + `transition`.
- `Avatar({ name: string; size?: "sm" | "md" | "lg" })` — инициалы через `initials()` из `@/lib/roster`.
- `Banner({ tone: "danger" | "success" | "info"; children })` — `role="alert"` для danger, `status` иначе.
- `Card({ tone?: "muted" | "money" | "inverted"; className?; children; as?: "div" | "section" })`.
- `ProgressBar({ value: number; max: number; tone?: "money" | "accent"; label: string })` — `role=progressbar`, ширина с `transition-[width] duration-300`.
- `SearchField({ value: string; onChange(v: string): void; placeholder: string })`.
- `ActionBar({ children })` — прилипающая нижняя панель (как `GameActionBar` сейчас).
- `Rating({ value: number | null; onChange?(v: number): void; max?: number })` — без `onChange` только показ.
- `index.ts` реэкспортирует всё из `ui/` (включая существующие `Button`, `AppModal`, `AppSelect`, `AppSwitch`, `AppInput`, `Sheet*`, `DropdownMenu*`, `ToggleGroup*`, `Chip`, `Spinner`) и перенесённые `ListRow`, `SectionTitle`, `ScreenHeader`, `EmptyState`, `LoadingState`, `ConfirmDialog`.

- [ ] **Step 1:** `pnpm add -D @testing-library/react @testing-library/dom jsdom`.
- [ ] **Step 2: Тесты `src/components/ui/ui.test.tsx`:**
  - `TapToggle`: `pressed=false` → `aria-pressed="false"`; клик вызывает `onToggle` 1 раз; `disabled` → клик не вызывает.
  - `Pill` filter: `active` → `aria-pressed="true"`.
  - `PillGroup`: клик по «Перевод» → `onChange("bank_transfer")`; повторный клик по выбранному при `allowEmpty` → `onChange(null)`, без `allowEmpty` — не вызывается.
  - `Segmented`: активная вкладка `aria-selected="true"`; клик по другой → `onChange`.
  - `Avatar name="Алексей Ким"` → текст «АК».
  - `Banner tone="danger"` → `role="alert"`.
  - `ProgressBar value=30 max=120` → `aria-valuenow="25"`.
  - `Rating value=3 onChange` → 5 кнопок; клик по 4-й → `onChange(4)`.
- [ ] **Step 3:** `pnpm test` → FAIL (модулей нет).
- [ ] **Step 4:** Реализовать, перенести `common/*`, обновить импорты, удалить `common/`.
- [ ] **Step 5:** `pnpm test && pnpm typecheck` → PASS.
- [ ] **Step 6: Commit** `feat: core UI library components`

---

### Task 3: `TimeField`

**Files:**
- Create: `src/lib/timeField.ts`, `src/lib/timeField.test.ts`, `src/components/ui/TimeField.tsx`, тест в `src/components/ui/ui.test.tsx`

**Interfaces (Produces):**
- `QUICK_TIMES: readonly string[]` (8 значений из Global Constraints), `GRID_MINUTES = ["00","15","30","45"]`.
- `normalizeTime(raw: string | null | undefined): string` — `"20:00:00"`/`"20:00"` → `"20:00"`, пусто/мусор → `""`.
- `minuteOptions(value: string): string[]` — `GRID_MINUTES`, плюс минуты `value`, если их нет в сетке, в порядке возрастания.
- `hourOptions(): string[]` — `"00".."23"`.
- `TimeField({ label: string; value: string; onChange(v: string): void; required?: boolean; placeholder?: string })` — поле + `Sheet side="auto"`: пилюли `QUICK_TIMES`, барабан, «Готово», «Очистить» если `!required`.

- [ ] **Step 1: Тесты `timeField.test.ts`:** `normalizeTime("20:00:00")==="20:00"`; `normalizeTime(null)===""`; `normalizeTime("25:99")===""`; `minuteOptions("20:10")` = `["00","10","15","30","45"]`; `minuteOptions("20:15")` = `GRID_MINUTES`; `hourOptions().length===24`.
- [ ] **Step 2: Тесты компонента:** значение `"20:10"` → поле показывает «20:10»; открыть → «Готово» без изменений → `onChange("20:10")`; тап «19:30» → `onChange("19:30")`; без `required` → «Очистить» → `onChange("")`; с `required` кнопки «Очистить» нет.
- [ ] **Step 3:** `pnpm test` → FAIL.
- [ ] **Step 4:** Реализовать. Барабан: две колонки `overflow-y-auto snap-y snap-mandatory`, строки 44px, выбранное — по центру (`scrollIntoView({block:"center"})` при открытии), выбор — тап по строке (кнопка) или стрелки ↑↓ при фокусе колонки.
- [ ] **Step 5:** `pnpm test` → PASS.
- [ ] **Step 6: Commit** `feat: custom TimeField`

---

### Task 4: `DateField`

**Files:**
- Create: `src/lib/dateField.ts`, `src/lib/dateField.test.ts`, `src/components/ui/DateField.tsx`, тест в `ui.test.tsx`

**Interfaces (Produces):**
- `monthGrid(year: number, month0: number): { iso: string; inMonth: boolean }[]` — 42 ячейки, неделя с понедельника.
- `stripDays(todayIso: string, count = 14): { iso: string; label: string }[]` — `label`: «Сегодня», «Завтра», дальше `"Пт 4"`.
- `shiftMonth(year: number, month0: number, delta: number): { year: number; month0: number }`.
- `DateField({ label: string; value: string; onChange(v: string): void; required?: boolean })` — поле показывает `formatDateHeadingRu(value)`; шторка: полоска `stripDays`, календарь с ← →, «сегодня» обведено, выбранное залито; тап = выбрать и закрыть.

- [ ] **Step 1: Тесты `dateField.test.ts`:** `monthGrid(2026, 11)` — длина 42, `[0].iso === "2026-11-30"` (понедельник), содержит `"2026-12-31"` с `inMonth`; `monthGrid(2028, 1).filter(c=>c.inMonth).length === 29`; `shiftMonth(2026, 11, 1)` → `{year: 2027, month0: 0}`; `shiftMonth(2027, 0, -1)` → `{2026, 11}`; `stripDays("2026-12-02")` — 14 элементов, `[0].label==="Сегодня"`, `[1].label==="Завтра"`, `[2]` = `{iso:"2026-12-04", label:"Пт 4"}`.
- [ ] **Step 2: Тест компонента:** значение `"2026-12-04"` → поле показывает «Пт, 4 декабря»; открыть → «←» из декабря 2026 → заголовок «Ноябрь 2026»; тап по дню «15» → `onChange("2026-11-15")`.
- [ ] **Step 3:** `pnpm test` → FAIL.
- [ ] **Step 4:** Реализовать (сегодня — через `todayISO()`).
- [ ] **Step 5:** `pnpm test` → PASS.
- [ ] **Step 6: Commit** `feat: custom DateField`

---

### Task 5: Витрина `/ui`

**Files:**
- Create: `src/pages/UiShowcasePage.tsx`
- Modify: `src/app/App.tsx`

**Interfaces:**
- Consumes: всё из `@/components/ui` (Tasks 2–4).
- Маршрут: `const SHOWCASE = import.meta.env.DEV || import.meta.env.MODE === "mock";` — `lazy(() => import(...))` и `<Route path="/ui">` только внутри `if (SHOWCASE)`-ветки, вне `AppLayout`, доступен без входа. Разделы: Кнопки, IconButton, TapToggle, Pill/PillGroup, Segmented, Поля (Input, Select, Switch, TimeField, DateField, SearchField), Avatar/Chip/Rating, Banner, Card/ProgressBar, ListRow/SectionTitle, EmptyState/LoadingState, Модалка/Шторка/Меню/ConfirmDialog (кнопки-открывашки), ActionBar. Вверху — переключатель темы.

- [ ] **Step 1:** Реализовать.
- [ ] **Step 2:** `node scripts/screenshots.mjs /ui` → 4 снимка, без ошибок страницы.
- [ ] **Step 3:** `pnpm build` (без mock) → `grep -rl "UiShowcase\|Витрина" dist/` пусто.
- [ ] **Step 4: Commit** `feat: /ui showcase (dev and mock only)`

---

### Task 6: Экран игры и команды на библиотеке

**Files:**
- Modify: `src/components/games/detail/*` (`GameHeader`, `GameMenu`, `MoneyCard`, `RosterList`, `RosterRow`, `ParticipantSheet`; `GameActionBar` → использует `ActionBar`), `src/pages/GameDetailPage.tsx` (баннеры, `Segmented`), `src/components/games/TeamsBoard.tsx`

**Interfaces:**
- Consumes: Task 2 (`IconButton`, `TapToggle`, `Pill`, `PillGroup`, `Segmented`, `Avatar`, `Banner`, `Card`, `ProgressBar`, `ActionBar`).

- [ ] **Step 1:** Заменить ручную разметку на компоненты библиотеки.
- [ ] **Step 2:** `pnpm test && pnpm typecheck` → PASS; `node scripts/ui-checks.mjs` → PASS; `node scripts/screenshots.mjs /games/game-today "/games/game-today#click=Команды · 2" /games/game-noend` → снимки совпадают с текущими по раскладке (сравнить глазами с прежними из `screenshots/`).
- [ ] **Step 3:** Ручная проверка Playwright: тап «оплатил» у должника уменьшает «осталось»; двойной тап — одно переключение.
- [ ] **Step 4: Commit** `refactor: game screen on UI library`

---

### Task 7: Остальные экраны, формы, каркас

**Files:**
- Modify: `src/pages/{DashboardPage,GamesPage,PlayersPage,PlayerDetailPage,VenuesPage,LoginPage,PublicGamePage}.tsx`, `src/components/games/{GameFormModal,AddParticipantsModal,GameListRow,TelegramPreviewModal}.tsx`, `src/components/players/{SkillRating,PositionChips,PlayerFormModal}.tsx`, `src/components/venues/VenueFormModal.tsx`, `src/components/layout/{Header,Sidebar,Brand}.tsx`, `README.md`

**Interfaces:**
- Consumes: Tasks 2–4. `GameFormModal`: поле «Дата» → `DateField required`, «Начало» → `TimeField required`, «Окончание» → `TimeField` (значение `""` ↔ `null` как сейчас). `SkillRating` → `Rating`. `PositionChips` → `Chip` из библиотеки.

- [ ] **Step 1:** Перевести.
- [ ] **Step 2:** README: раздел «Библиотека интерфейса» — где лежит, `/ui`, правило «новый экран использует только `@/components/ui`; нужного нет — сначала в библиотеку и на витрину».
- [ ] **Step 3:** `pnpm test && pnpm typecheck && pnpm build` → PASS.
- [ ] **Step 4:** `node scripts/screenshots.mjs` (все маршруты по умолчанию + `/players/p1`, `/login?nosession=1`, `/games/game-today/view`) → без ошибок страницы и горизонтального скролла; открыть форму игры, снять поле даты и времени на 390 и 1280.
- [ ] **Step 5: Commit** `refactor: all screens on UI library, custom date/time in game form`

---

### Task 8: Финальная проверка охвата

**Files:** — (только проверки; правки, если grep что-то найдёт)

- [ ] **Step 1:** `grep -rnE "<button[^>]*className=" src/pages src/components/{games,players,venues,layout}` → пусто, кроме `NavLinks.tsx`/`BottomNav.tsx` (исключение из спеки). Аналогично `grep -rn "bg-danger-soft px-4 py-3\|size-10 shrink-0 items-center justify-center rounded-full" src/pages src/components/{games,players,venues,layout}` → пусто.
- [ ] **Step 2:** `node scripts/ui-checks.mjs` → все PASS; `pnpm test` → PASS.
- [ ] **Step 3: Commit** (если были правки) `chore: finish UI library migration`
