# Скелетоны — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** заменить «Загрузка...» на скелетоны в форме загруженных экранов.
**Spec:** [../specs/2026-12-09-skeletons-design.md](../specs/2026-12-09-skeletons-design.md)

## Global Constraints
- Keyframes только через `opacity`/`background-position`, не `transform`; при prefers-reduced-motion без блика.
- Скелетон — `role="status"`, `aria-label="Загрузка"`, блоки `aria-hidden`.
- Без горизонтального скролла на 320px.

## Review Focus
1. Скелетон и загруженный экран расходятся по высоте заголовка → прыжок. Сверка скриншотов.
2. Тёмная тема: блоки видны на `bg-background` и на карточках (`bg-surface-secondary`).
3. Пока грузится код страницы в админке, нижнее меню не пропадает.

### Task 1: Библиотека
- `src/components/ui/Skeleton.tsx`: `Skeleton({ className })`, `SkeletonGroup({ children, className })` (role=status), `SkeletonListRow({ leading?: "avatar" | "date" | "index" | "none", trailing?: "text" | "stack" | "round" | "buttons" | "none" })`, `SkeletonScreenHeader({ subtitle?, actions?: number })`, `SkeletonBackHeader({ action? })`.
- CSS `.skeleton` с shimmer в `global.css`.
- Тест `Skeleton.test.tsx`: группа имеет role status и aria-label «Загрузка»; блоки aria-hidden.
- Витрина `/ui`.

### Task 2: Скелетоны экранов
- `src/components/skeletons/*` — по одному на экран; подставить вместо `LoadingState`/`Spinner` во всех 16 местах; `Suspense` вокруг `Outlet` в `AppLayout`.
- `LoadingState`/`LoadingStateScreen` удалить, если больше не используются.
- Тест: `pnpm typecheck && pnpm test`; скриншоты скелетонов (мок с задержкой `?slow`) на 320/390 рядом с загруженными.

### Task 3: Память
- CLAUDE.md: правило «загрузка экрана = скелетон из `@/components/ui`»; PROJECT_LOG.
