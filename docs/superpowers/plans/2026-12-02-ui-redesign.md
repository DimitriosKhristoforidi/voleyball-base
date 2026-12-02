# Редизайн «тап-лист» — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Перевести всё приложение на стиль «тап-лист»: экран игры с отметкой «пришёл/оплатил» в один тап, списки вместо таблиц, новый каркас навигации, без прослойки HeroUI.

**Architecture:** Переделка на месте, экран за экраном. Чистая логика списка участников выносится в `src/lib/roster.ts` (покрыта тестами vitest). Для проверки без живой базы — режим `vite --mode mock`: алиасы подменяют `@/lib/supabase` и `@/services/*` на in-memory реализации из `src/mocks/`. Скриншоты — Playwright-скриптом по этому режиму.

**Tech Stack:** React 19, TypeScript, Vite 5, Tailwind v4, Radix/shadcn, lucide-react, vitest (новое, dev), Playwright (предустановлен).

**Spec:** `docs/superpowers/specs/2026-12-02-ui-redesign-design.md`
**Макет:** https://claude.ai/artifact/GPYhJFPNJSdSKb58DdyptV (артборд «1 · Тап-лист»)

## Global Constraints

- Шрифт Onest 400/500/600/700 (Google Fonts, `subset` с кириллицей) через `<link>` в `index.html`.
- Светлая тема: фон `#FFFFFF`, текст `#171717`, вторичный `#525252`/`#737373`, разделители `#F0F0F0`/`#E5E5E5`, подложка `#F5F5F5`; основное действие `#171717` / белый текст; деньги `#EA580C`, мягкий `#FFF4ED`, текст `#C2410C`.
- Тёмная тема сохраняется (класс `.dark`, `src/lib/theme.tsx` без изменений логики).
- Минимальная зона нажатия 44px; круглые тап-кнопки 44×44.
- Нет горизонтального скролла страницы на ширине 360–390px.
- Не меняется: схема БД, `src/lib/payments.ts`, edge-функции, `src/services/telegramService.ts`. В сервисы можно добавлять только методы чтения.
- Весь пользовательский текст — на русском, валюта из `venue.currency` (по умолчанию `KGS`, как сейчас).
- Мок-режим никогда не попадает в продакшен-сборку: алиасы только при `mode === "mock"`.
- После каждой задачи: `pnpm typecheck` и `pnpm build` проходят.

## Review Focus

1. Быстрый двойной тап по «пришёл»/«оплатил» — пока строка в `pendingIds`, её кнопки `disabled`; второй тап не шлёт второй запрос (тест в Task 3 для `nextPaidPatch` идемпотентности + ручная проверка в Task 4).
2. Игра без `total_cost` или без `end_time` — плашка денег показывает «Стоимость не задана», нигде нет `NaN`/`null сом` (тест `equalShare`/`moneySummary` в Task 3).
3. Длинные имена и 320px ширина — имя обрезается `truncate`, кнопки не сжимаются (скриншот 320px в Task 4).
4. Отменённая игра — баннер, кнопки напоминания/отправки составов `disabled` (мок-данные содержат отменённую игру; скриншот в Task 4).
5. Игра без участников — пустое состояние с кнопкой «Добавить игроков» вместо пустого списка (мок-игра без участников; скриншот в Task 4).

---

### Task 1: Мок-режим, vitest и скрипт скриншотов

**Files:**
- Create: `src/mocks/data.ts`, `src/mocks/supabase.ts`, `src/mocks/gamesService.ts`, `src/mocks/playersService.ts`, `src/mocks/venuesService.ts`, `src/mocks/telegramService.ts`, `src/mocks/data.test.ts`
- Create: `scripts/screenshots.mjs`
- Modify: `vite.config.ts`, `package.json`, `README.md` (раздел «Мок-режим»)

**Interfaces:**
- Produces: `pnpm dev:mock` (`vite --host --mode mock`), `pnpm test` (`vitest run`), `node scripts/screenshots.mjs [route...]` → PNG в `screenshots/` (в `.gitignore`).
- Mock-модули экспортируют те же имена и типы, что реальные: `export const gamesService: typeof Real.gamesService`, где `import type * as Real from "../services/gamesService"` (относительный путь, чтобы не зациклить алиас). То же для `gameParticipantsService`, `teamsService`, `GamesListFilter`, `playersService`, `venuesService`, `telegramService`.
- `src/mocks/supabase.ts` экспортирует `supabase` с `auth.getSession()` → сессия `{ user: { email: "demo@local" } }`, `onAuthStateChange` → noop-подписка, `signInWithPassword`/`signOut` → resolve.
- `src/mocks/data.ts`: in-memory store `db = { players, venues, games, participants, teams }` + `uid()`. Данные: 14 игроков (имена из макета + 2 неактивных), 2 площадки (`СК «Динамо»`, 600 KGS/час, адрес и `map_url`; вторая без карты), игры: (а) сегодня 20:00–22:00, `total_cost` 4800, 12 участников со смесью статусов (≥1 `cancelled`, ≥1 `absent`, 8 оплатили, 2 команды с составами); (б) через неделю без участников; (в) прошлая `completed` всё оплачено; (г) `cancelled`; (д) без `total_cost` и без `end_time`. Один игрок с длинным именем «Александра Константинопольская-Белоусова».
- Мутации меняют `db` (сохраняются до перезагрузки), задержка `await sleep(150)`.

- [ ] **Step 1:** `pnpm add -D vitest`; в `package.json` скрипты `"test": "vitest run"`, `"dev:mock": "vite --host --mode mock"`.
- [ ] **Step 2: Тест на мок-стор** — `src/mocks/data.test.ts`:
  - `gameParticipantsService.update(id, { has_paid: true })` → `getDetail(gameId)` возвращает участника с `has_paid === true`;
  - `gamesService.list({ range: "upcoming" })` не содержит прошлую игру и отсортирован по `game_date` по возрастанию;
  - `getDetail` игры (а) возвращает 12 участников с заполненным `player` и 2 команды.
- [ ] **Step 3:** `pnpm test` → FAIL (модулей нет).
- [ ] **Step 4:** Реализовать мок-модули по Interfaces. В `vite.config.ts` экспорт `defineConfig(({ mode }) => …)`; при `mode === "mock"` добавить алиасы точными строками: `"@/lib/supabase"`, `"@/services/gamesService"`, `"@/services/playersService"`, `"@/services/venuesService"`, `"@/services/telegramService"` → файлы `src/mocks/*` (массивом `alias: [{ find, replacement }, …, { find: "@", … }]`, точные раньше `@`).
- [ ] **Step 5:** `pnpm test` → PASS.
- [ ] **Step 6: Скрипт скриншотов** `scripts/screenshots.mjs`: поднимает `vite --mode mock --port 5199` дочерним процессом, ждёт порт, для каждого маршрута (по умолчанию `/`, `/games`, `/games/<id игры (а)>`, `/players`, `/venues`) снимает 390×844 и 1280×800 (`deviceScaleFactor: 1`), светлую и тёмную (`localStorage vb-theme`), файлы `screenshots/<route>-<w>-<theme>.png`. Id игры (а) — фиксированный `"game-today"` в `data.ts`.
- [ ] **Step 7:** `node scripts/screenshots.mjs` → файлы созданы, на `/games/game-today` виден текущий (старый) экран игры с данными.
- [ ] **Step 8:** `pnpm typecheck && pnpm build` → ок; `grep -r "mocks" dist/` → пусто.
- [ ] **Step 9: Commit** `feat: mock data mode, vitest and screenshot script`

---

### Task 2: Стиль и каркас навигации

**Files:**
- Modify: `src/styles/global.css` (значения токенов), `index.html` (шрифт Onest), `src/components/layout/AppLayout.tsx`, `Sidebar.tsx`, `NavLinks.tsx`, `Brand.tsx`, `Header.tsx`
- Create: `src/components/layout/BottomNav.tsx`, `src/components/layout/PageContainer.tsx`
- Delete: `src/components/layout/MobileNavDrawer.tsx`

**Interfaces:**
- Produces: `<PageContainer narrow?>` — обёртка контента (`narrow` → `max-w-[720px] mx-auto`). `<BottomNav />` — фиксированная снизу (`md:hidden`), 4 вкладки «Главная · Игры · Игроки · Площадки» (иконки как в `NavLinks`), учитывает `env(safe-area-inset-bottom)`. AppLayout скрывает BottomNav на маршрутах `/games/:id` (через `useMatch("/games/:id")`) и добавляет `pb-24` к `main`, когда она видна.
- Токены: те же имена CSS-переменных (`--accent`, `--surface` и т.д.), новые значения: `--accent` = `#171717` (тёмная тема — `#FAFAFA`), добавить `--money`, `--money-soft`, `--money-soft-foreground` (+ `--color-money*` в `@theme inline`). `--radius: 1rem`. `font-family: Onest, system-ui, sans-serif` на `body`.
- Header: на `< md` не рендерится; на `md+` — тонкая строка с темой и «Выйти». На телефоне тема и выход — в меню «⋯» на главной (Task 6).

- [ ] **Step 1:** Токены, шрифт, BottomNav, PageContainer, правка AppLayout/Sidebar/Header, удаление MobileNavDrawer.
- [ ] **Step 2:** `pnpm typecheck && pnpm build` → ок.
- [ ] **Step 3:** `node scripts/screenshots.mjs /players` → на 390 нижняя панель видна, хедера нет, нет горизонтального скролла (`document.documentElement.scrollWidth <= 390` — скрипт пишет предупреждение в консоль, если нет; добавить эту проверку в скрипт).
- [ ] **Step 4: Commit** `feat: new tokens, Onest font, bottom nav shell`

---

### Task 3: Логика списка участников (`src/lib/roster.ts`)

**Files:**
- Create: `src/lib/roster.ts`, `src/lib/roster.test.ts`

**Interfaces:**
- Consumes: `GameDetail`, `ParticipantWithPlayer`, `GameParticipantUpdate` из `@/types/domain`; `CostBreakdown`, `calculateParticipantPayments`, `defaultBillableForStatus` из `@/lib/payments`.
- Produces:
  - `type RosterFilter = "all" | "unpaid" | "absent"`
  - `interface RosterRow { participant: ParticipantWithPlayer; initials: string; teamName: string | null; isHere: boolean; isPaid: boolean; isCancelled: boolean; owed: number; caption: string }`
  - `buildRoster(game: GameDetail, breakdown: CostBreakdown, filter: RosterFilter): RosterRow[]`
  - `rosterCounts(game: GameDetail): { here: number; expected: number; paid: number; billable: number; unpaid: number; absent: number }`
  - `equalShare(breakdown: CostBreakdown): number | null`
  - `nextAttendPatch(p: ParticipantWithPlayer): GameParticipantUpdate`
  - `nextPaidPatch(p: ParticipantWithPlayer, owed: number): GameParticipantUpdate`

- [ ] **Step 1: Тесты** `src/lib/roster.test.ts` (фабрика участника внутри теста):
  - `buildRoster`: `cancelled` идут последними, `isCancelled === true`; порядок остальных — по `player.full_name` (`localeCompare("ru")`).
  - filter `"unpaid"`: только `is_billable && !has_paid` и не `cancelled`; `"absent"`: статус не `attended` и не `cancelled`.
  - `initials("Алексей Ким") === "АК"`, одно слово → 1 буква, длинное двойное имя → 2 буквы.
  - `caption`: в команде A и оплатил → `"Команда A · оплатил"`; без команды, должен 400 → `"должен 400 сом"`; `!is_billable` и не оплатил → `"не учитывается"`.
  - `currencyLabel("KGS") === "сом"`, `currencyLabel("USD") === "USD"`.
  - `rosterCounts`: 12 участников, 1 `cancelled`, 9 `attended`, 8 оплатили из 10 billable → `{ here: 9, expected: 11, paid: 8, billable: 10, unpaid: 2, absent: 2 }`.
  - `equalShare`: все billable с одинаковым `owed_amount` 400 → `400`; разные → `null`; `total_cost === null` → `null`; нет billable → `null`.
  - `nextAttendPatch`: `confirmed` → `{ status: "attended", is_billable: true }`; `attended` → `{ status: "confirmed", is_billable: defaultBillableForStatus("confirmed") }`; `absent` → `attended`.
  - `nextPaidPatch`: не оплачен, `paid_amount null`, `payment_method null`, owed 400 → `{ has_paid: true, paid_amount: 400, payment_method: "cash" }`; уже есть `paid_amount 300`, `bank_transfer` → `{ has_paid: true }` (не перетирает); оплачен → `{ has_paid: false, paid_amount: null, payment_method: null }`; owed 0 → `paid_amount` не ставится.
- [ ] **Step 2:** `pnpm test src/lib/roster.test.ts` → FAIL.
- [ ] **Step 3:** Реализовать. `caption = [teamName && \`Команда ${teamName}\`, payPart].filter(Boolean).join(" · ")`, где `payPart` — «оплатил» / «должен N <валюта>» / «не учитывается». Валюта: `game.venue?.currency ?? "KGS"` через экспортируемый `currencyLabel(code: string): string` («сом» для `KGS`, иначе сам код).
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5: Commit** `feat: roster helpers for tap-list game screen`

---

### Task 4: Экран игры — шапка, деньги, список, нижняя панель

**Files:**
- Modify: `src/pages/GameDetailPage.tsx` (переписать разметку; логика `patchParticipant`, превью Telegram, удаление — сохранить)
- Create: `src/components/games/detail/GameHeader.tsx`, `MoneyCard.tsx`, `RosterList.tsx`, `RosterRow.tsx`, `GameActionBar.tsx`, `GameMenu.tsx`

**Interfaces:**
- Consumes: Task 3 (`buildRoster`, `rosterCounts`, `equalShare`, `nextAttendPatch`, `nextPaidPatch`, `currencyLabel`), Task 2 (`PageContainer`).
- Produces:
  - `RosterRow` props: `{ row: RosterRow; pending: boolean; error?: { message: string; retry: () => void }; onToggleHere(): void; onTogglePaid(): void; onOpen(): void }`.
  - `GameMenu` props: `{ game: GameDetail; onEdit(): void; onReminder(withImage: boolean): void; onCopyLink(): void; onDelete(): void; disabled: boolean }` — пункты: «Изменить игру», «Напоминание без QR», «Напоминание с QR», «Скопировать ссылку для игроков», «Удалить игру»; под ними блок «Об игре»: длительность, игровое время, общая стоимость (+ «авто из цены площадки»), время последнего напоминания.
  - Вкладки `Игроки | Команды` — `ToggleGroup` из `ui/toggle-group`; состояние вкладки в `useState<"players" | "teams">`. «Команды» в этой задаче рендерит существующий `TeamsBoard` как есть.
- Поведение строго по спеке, раздел «Экран игры», пункты 1–5 и 8. «Изменить игру» и «Удалить игру» переносятся из `GamesPage` (существующие `GameFormModal` и `ConfirmDialog`), после удаления — `navigate("/games")`.
- Кнопка «Напомнить в чат» открывает маленькое меню (DropdownMenu) «Без QR / С QR» → превью (`TelegramPreviewModal`, как сейчас). `disabled`, если `game.status === "cancelled"`.
- Пустой список → `EmptyState` «Участников пока нет» с кнопкой «Добавить игроков».

- [ ] **Step 1:** Компоненты и новая разметка страницы. Тап по строке (кроме кнопок) вызывает `onOpen` — в этой задаче no-op (шторка в Task 5).
- [ ] **Step 2:** `pnpm typecheck && pnpm build` → ок.
- [ ] **Step 3:** `node scripts/screenshots.mjs /games/game-today /games/<пустая> /games/<отменённая> /games/<без стоимости>` + снимок 320px для `/games/game-today` → сверить с макетом: плашка «1 200 сом осталось собрать», фильтры с числами, длинное имя обрезано, отменённая игра с баннером и неактивной кнопкой, пустая — EmptyState, без стоимости — «Стоимость не задана».
- [ ] **Step 4:** Ручная проверка в `pnpm dev:mock` через Playwright: клик «оплатил» у должника → «осталось» уменьшилось на его долг; двойной быстрый клик → состояние переключилось один раз.
- [ ] **Step 5: Commit** `feat: tap-list game screen`

---

### Task 5: Шторка игрока на экране игры

**Files:**
- Create: `src/components/games/detail/ParticipantSheet.tsx`
- Modify: `src/components/ui/sheet.tsx` (добавить `side="bottom"`), `src/pages/GameDetailPage.tsx`

**Interfaces:**
- Consumes: `patchParticipant` и обработчики из `GameDetailPage` (`handleStatusChange`, `handleBillableToggle`, `handlePlayedHoursBlur`, `handlePlayedResetToFull`, `handlePaidAmountBlur`, `handlePaymentMethodChange`, `handleRemove`) — передаются пропсами.
- Produces: `ParticipantSheet` props `{ participant: ParticipantWithPlayer | null; payment: ParticipantPayment | undefined; currency: string; gameDurationMinutes: number | null; onOpenChange(open: boolean): void; onStatus(s: ParticipantStatus): void; onBillable(v: boolean): void; onHoursBlur(raw: string): void; onFullTime(): void; onAmountBlur(raw: string): void; onMethod(m: PaymentMethod | null): void; onRemove(): void }`.
- Содержимое: имя + позиции (`PositionChips`) + ссылка «Профиль» (`/players/:id`) и Telegram; статус — `ToggleGroup` из 5 значений; «Сыграл, ч» + «полное время»; «Учитывать в оплате» (`AppSwitch`); «Сумма» и «Способ» (`ToggleGroup` 3 значения + сброс); «Убрать из игры» (через `ConfirmDialog`). `side="bottom"` на `< md`, `side="right"` на `md+` (`useMediaQuery` не вводить — два класса через Tailwind на одном `SheetContent` с вариантом, решение исполнителя).
- Удалить из `GameDetailPage` старую мобильную карточку-раскрывашку и широкую таблицу, а также закомментированные `handleAttendedToggle`/`handleAbsentToggle`.

- [ ] **Step 1:** Реализовать, подключить `onOpen` из Task 4.
- [ ] **Step 2:** `pnpm typecheck && pnpm build` → ок.
- [ ] **Step 3:** Playwright в мок-режиме: открыть шторку, сменить способ оплаты на «Перевод», закрыть, открыть снова → «Перевод» выбран; скриншот шторки 390 и 1280.
- [ ] **Step 4: Commit** `feat: participant sheet with rare fields`

---

### Task 6: Вкладка «Команды» и главная

**Files:**
- Modify: `src/components/games/TeamsBoard.tsx` (стиль, `hero` → прямые импорты), `src/pages/DashboardPage.tsx`
- Create: `src/components/common/ListRow.tsx`

**Interfaces:**
- Produces: `ListRow` props `{ to?: string; onClick?(): void; leading?: ReactNode; title: ReactNode; subtitle?: ReactNode; trailing?: ReactNode; muted?: boolean }` — строка списка в стиле экрана игры (min-h 56, разделитель снизу, `truncate` у title/subtitle). Используется в Tasks 6–8.
- Главная: карточка ближайшей игры (дата крупно, время · площадка, «осталось собрать» оранжевым — через `gamesService.getDetail(next.id)` + `calculateParticipantPayments`; кнопка «Открыть»); блок «Кто должен» (`listUnpaidUpcoming`, `ListRow` → игра); блок «Дальше» — остальные предстоящие игры. Плитки-счётчики удалить. Меню «⋯» в заголовке главной на `< md`: тема, выйти.
- TeamsBoard: логика и пропсы не меняются; кнопки-иконки → новые стили, колонки — карточки с `rounded-2xl bg-surface-secondary`.

- [ ] **Step 1:** Реализовать.
- [ ] **Step 2:** `pnpm typecheck && pnpm build` → ок.
- [ ] **Step 3:** Скриншоты `/` и вкладки «Команды» (скрипт: параметр `?tab=teams` не вводить — кликнуть вкладку в скрипте для этого маршрута) → без таблиц, без горизонтального скролла.
- [ ] **Step 4: Commit** `feat: dashboard and teams tab in new style`

---

### Task 7: Игры, Игроки, профиль игрока, Площадки

**Files:**
- Modify: `src/pages/GamesPage.tsx`, `PlayersPage.tsx`, `PlayerDetailPage.tsx`, `VenuesPage.tsx`, `src/components/players/SkillRadar.tsx`/`SkillRating.tsx` (только цвета)
- Modify: `src/services/gamesService.ts` — новый метод чтения; `src/mocks/gamesService.ts` — то же.

**Interfaces:**
- Consumes: `ListRow` (Task 6), `PageContainer` (Task 2).
- Produces: `gamesService.listWithParticipants(filter: GamesListFilter): Promise<GameDetail[]>` — тот же запрос, что `list`, плюс `participants:game_participants(*, player:players(*))`, `teams: []`.
- Игры: две секции «Предстоящие» / «Прошедшие» (прошедшие свёрнуты под кнопкой «Показать прошедшие»), строка: дата · время, площадка, справа «собрано / всего» или бейдж статуса для отменённых. Тап → игра. Кнопка «+ Игра» (существующий `GameFormModal`). Изменить/удалить со списка убрать (теперь в меню игры, Task 4).
- Игроки: поиск, `ListRow` (инициалы, имя, позиции, средний рейтинг справа), неактивные — `muted` и в конце. Тап → профиль. «+ Игрок». Изменить/активировать — на профиле.
- Профиль: тот же контент в карточках нового стиля; кнопки «Изменить», «Деактивировать/Активировать».
- Площадки: `ListRow` (название, адрес, цена/час справа). Тап → `VenueFormModal` на редактирование; иконка карты — внешняя ссылка; удаление — внутри модалки.

- [ ] **Step 1: Тест** в `src/mocks/data.test.ts`: `gamesService.listWithParticipants({ range: "upcoming" })` для `game-today` возвращает 12 участников.
- [ ] **Step 2:** `pnpm test` → FAIL; реализовать метод в моке и в реальном сервисе; `pnpm test` → PASS.
- [ ] **Step 3:** Переписать страницы.
- [ ] **Step 4:** `pnpm typecheck && pnpm build` → ок; скриншоты `/games`, `/players`, `/players/<id>`, `/venues` → без таблиц, без горизонтального скролла.
- [ ] **Step 5: Commit** `feat: list screens in tap-list style`

---

### Task 8: Модалки, логин, публичная страница

**Files:**
- Modify: `src/components/ui/AppModal.tsx`, `src/components/ui/dialog.tsx`, `src/components/games/GameFormModal.tsx`, `AddParticipantsModal.tsx`, `TelegramPreviewModal.tsx`, `src/components/players/PlayerFormModal.tsx`, `src/components/venues/VenueFormModal.tsx`, `src/pages/LoginPage.tsx`, `src/pages/PublicGamePage.tsx`

**Interfaces:**
- `AppModal` — API не меняется; на `< md` рендерится как нижняя шторка на всю ширину (`rounded-t-3xl`, `max-h-[90dvh]`, футер прилипает к низу), на `md+` — диалог.
- Модалки форм: поля те же; внутренние импорты `hero` → прямые.
- `AddParticipantsModal`: список с поиском, строки с чекбоксом на всю строку (тап по строке = выбрать), кнопка «Добавить N».
- Логин и публичная страница: новый стиль, структура та же.

- [ ] **Step 1:** Реализовать.
- [ ] **Step 2:** `pnpm typecheck && pnpm build` → ок.
- [ ] **Step 3:** Скриншоты: `/login` (скрипт: для этого маршрута мок-сессия отключается флагом `?nosession=1`, который `src/mocks/supabase.ts` читает из `location.search`), `/games/game-today/view`, открытая форма игры на 390 и 1280.
- [ ] **Step 4: Commit** `feat: sheets for forms, restyled login and public page`

---

### Task 9: Удаление прослойки HeroUI и мёртвого кода

**Files:**
- Delete: `src/components/ui/hero.ts`, неиспользуемые `src/components/ui/*` (`scroll-shadow.tsx`, `link.tsx`, `table.tsx`, `card.tsx` — если на них не осталось импортов), `src/components/common/StatusChips.tsx`/`PageHeader.tsx` при отсутствии импортов.
- Modify: `src/components/ui/button.tsx` — убрать `onPress`, `isIconOnly`, `isDisabled`, `isPending`→ оставить как `loading`, `startContent`, `fullWidth`; варианты: `primary` (тёмная), `secondary` (подложка `#F5F5F5`), `ghost`, `danger`, `money`; размеры `sm` 36, `md` 44, `lg` 52, `icon` 44×44 круглая. Все вызовы обновить.
- Modify: `README.md` — разделы «Stack»/«Folder structure» (без HeroUI), «Мок-режим».

- [ ] **Step 1:** `grep -rn "onPress\|isIconOnly\|startContent\|ui/hero\|Card.Content\|Table.Column" src` → список мест; заменить все.
- [ ] **Step 2:** Тот же grep → пусто.
- [ ] **Step 3:** `pnpm test && pnpm typecheck && pnpm build` → ок.
- [ ] **Step 4:** Полный прогон `node scripts/screenshots.mjs` → все маршруты, светлая и тёмная тема, без предупреждений о горизонтальном скролле.
- [ ] **Step 5: Commit** `refactor: drop HeroUI compat layer`
