# Команды-варианты (часть 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Команды за вечер — самостоятельные варианты: любой размер, игрок может быть в нескольких; «Разбить» само создаёт набор команд; отдельная вкладка «Команды».

**Architecture:** Новая таблица `game_team_members(team_id, player_id)` заменяет `game_participants.team_id` (колонку пока не удаляем — её читает задеплоенный бот; удалим в части 3). Игра грузится тем же одним запросом, команды приходят с `members` (player ids). Логика деления — чистые функции в `src/lib/teams.ts`.

**Tech Stack:** Postgres (миграция + SQL-тест), React + TanStack Query, Deno edge functions.

**Spec:** `docs/superpowers/specs/2026-12-12-teams-board-public-app-design.md` (часть 1).

## Global Constraints

- Только отмеченные «пришёл» (`canPlay`) попадают в новые команды и в снимок партии.
- `SECURITY DEFINER` — с `set search_path = public, pg_temp`.
- Интерфейс из `@/components/ui`, иконки lucide, тексты по-русски; данные через `src/queries/*`, оптимистично.
- Выкатка: миграция → редеплой `send-game-reminder` (и `telegram-bot`, `scheduled-tasks`, т. к. общий `_shared/game-data.ts`) → слияние фронта. Прод — только после «да».
- `pnpm typecheck && pnpm test && pnpm lint && pnpm test:sql`.

## Review Focus

1. Игрок в обеих командах партии: в снимок не попадает ни за одну (SQL-тест в Task 1).
2. Удалили участника из встречи — он пропадает из команд этой встречи, но не из истории партий (Task 1).
3. Объединение дубля переносит членство без конфликта ключа, если оба были в одной команде (Task 1).
4. «Разбить» при 4 игроках → 2+2; при 3 недоступно (Task 2).
5. Снятый с «пришёл» остаётся в карточке приглушённым и не считается в силе команды (Task 4).

---

### Task 1: Миграция `20261219000000_team_members.sql`

**Files:** Create migration; Modify `supabase/tests/rounds.test.sql` (или новый `team_members.test.sql`).

- Таблица `game_team_members(team_id uuid → game_teams on delete cascade, player_id uuid → players on delete cascade, created_at timestamptz default now(), primary key(team_id, player_id))`, индекс по `player_id`; RLS: `authenticated` всё, `anon` отозван; явные гранты как в `game_rounds`.
- Перенос: `insert … select gp.team_id, gp.player_id from game_participants gp where gp.team_id is not null on conflict do nothing`.
- Триггер `after delete on game_participants`: удалить членство этого игрока в командах этой игры.
- `finish_round`: снимок = члены `team_a`/`team_b` с участием `attended` в игре, **кроме** игроков, состоящих в обеих.
- `merge_players`: перед удалением дубля — `insert into game_team_members(team_id, player_id) select team_id, p_into … on conflict do nothing`, затем удалить строки дубля.
- `start_round` не меняется.

- [ ] SQL-тесты (RED): перенос team_id; снимок без общего игрока; удаление участника чистит членство и не трогает `game_round_players`; merge с общей командой не падает.
- [ ] Миграция → `pnpm test:sql` GREEN. Коммит.

### Task 2: Логика деления

**Files:** `src/lib/teams.ts`, `src/lib/teams.test.ts`

**Interfaces — Produces:**
- `teamCountFor(n: number): number` → `n < 4 ? 0 : Math.max(2, Math.floor(n / 6))`.
- `splitPlayers(players: { player_id: string }[], skillsByPlayer?: ReadonlyMap<string, SkillValues>): string[][]` — группы player ids, `teamCountFor(players.length)` групп, размеры отличаются ≤ 1, жадно по силе как сейчас.
- `playerStrengths(...)` и `teamStrength(...)` — ключ **player_id**.
- `computeAutoSplit` удаляется.

- [ ] Тесты: размеры для 3 (пусто), 4 → [2,2], 12 → [6,6], 14 → [7,7], 18 → [6,6,6], 20 → [7,7,6]; сильные расходятся по разным командам. RED → реализация → GREEN. Коммит.

### Task 3: Данные: типы, сервисы, моки, хуки

**Files:** `src/types/domain.ts`, `src/types/database.ts`, `src/services/gamesService.ts`, `src/mocks/gamesService.ts`, `src/mocks/data.ts`, `src/queries/gameQueries.ts` (+ тесты)

**Interfaces — Produces:**
- `GameTeam` получает `members: string[]` (player ids); `getDetail` select `teams:game_teams(*, members:game_team_members(player_id))`, приводится к `string[]`.
- `teamsService.create(payload & { member_ids?: string[] }) → GameTeam`, `createMany(gameId, teams: {name,color,sort_order,member_ids}[])`, `addMember(teamId, playerId)`, `removeMember(teamId, playerId)`, `remove(id)` (как сейчас).
- Хуки: `useToggleMember(gameId): (teamId, playerId, on: boolean) => Promise<void>` — оптимистично в `members`, откат при ошибке; `useAssignTeams` удаляется.

- [ ] Тест хука: тап добавляет сразу, ошибка откатывает; сервисный тест select. RED → GREEN. Моки переносят `team_id` демо-данных в `members`. Коммит.

### Task 4: Вкладка «Команды» и «Партии»

**Files:** `src/components/games/TeamsBoard.tsx` (переписать), новый `TeamMembersSheet.tsx`, `SendTeamsSheet.tsx`, `src/components/games/RoundsPanel.tsx`, `src/pages/GameDetailPage.tsx`, `src/lib/roster.ts`, `src/lib/telegramPreview.ts`, `src/services/telegramService.ts`, тесты.

- Вкладки: «Игроки · N», «Команды · K», «Партии · M».
- `TeamsBoard`: карточки (цвет, название, сила, игроки; снятый с «пришёл» — приглушён, вне силы), «Игроки» → лист с галочками отмеченных «пришёл», «Копировать», «Удалить» (ошибка «Команда уже играла в партиях»), «+ Команда», «Разбить» (активна при ≥ 4 пришедших; подтверждение «Создать K команд из N игроков?»; создаёт новые команды через `createMany`), «Составы в чат» → `SendTeamsSheet`.
- `SendTeamsSheet`: галочки команд, заранее — не игравшие в завершённых партиях; превью `buildTeamsPreview(game, teamIds)`: команды, игрок может стоять в двух, «Без команды» — пришедшие вне выбранных. `telegramService.sendGameTeams(gameId, teamIds)` шлёт `team_ids`.
- `RoundsPanel`: команды «готовы», если в них есть пришедший; при выборе двух с общим игроком — предупреждение «Игрок X в обеих командах — в статистику партии не попадёт». Состав сыгранной партии — из снимка (как сейчас).
- `roster.ts`: подпись — последняя созданная команда игрока (по `created_at` команды).

- [ ] Тесты: `TeamsBoard` (Разбить недоступна при 3; лист игроков отмечает; снятый с «пришёл» приглушён), `buildTeamsPreview` (две команды, общий игрок, «Без команды»), `roster` подпись. RED → GREEN. Скриншоты мок-режима. Коммит.

### Task 5: Бот

**Files:** `supabase/functions/_shared/game-data.ts`, `_shared/telegram-message.ts`, `send-game-reminder/index.ts`, их тесты.

- `game-data`: команды с `members` из `game_team_members`; участники без `team_id`.
- `buildTeamsMessage(game, url, teamIds?)` — та же логика, что превью (Task 4); `send-game-reminder` берёт `team_ids` из тела (нет — все команды).
- [ ] Тесты функций RED → GREEN, `pnpm typecheck`. Коммит.

### Task 6: Память

- [ ] `CLAUDE.md` (предметное правило «Партии» → команды-варианты, `game_team_members`), `docs/PROJECT_LOG.md`. Коммит, пуш.
