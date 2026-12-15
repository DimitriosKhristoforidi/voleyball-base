/* Per-screen loading skeletons: same boxes as the loaded screens, so nothing jumps. */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, GitCompare } from "lucide-react";
import {
  Button,
  IconButton,
  Segmented,
  Skeleton,
  SkeletonGroup,
  SkeletonList,
  SkeletonScreenHeader,
} from "@/components/ui";

function SectionTitleSkeleton({ action }: { action?: boolean }) {
  return (
    <div className="mb-1 mt-7 flex h-5 items-center justify-between">
      <Skeleton className="h-3 w-28" />
      {action && <Skeleton className="h-3 w-16" />}
    </div>
  );
}

/** Title (28px) + one muted subtitle line, as on detail screens. */
function TitleBlock({ lines = 1, className }: { lines?: number; className?: string }) {
  return (
    <div className={className}>
      <div className="flex h-[35px] items-center">
        <Skeleton className="h-7 w-48 rounded-xl" />
      </div>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="mt-1 flex h-[22px] items-center">
          <Skeleton className={i === 0 ? "h-4 w-44" : "h-3.5 w-32"} />
        </div>
      ))}
    </div>
  );
}

/** Rounded card holding a radar chart and its bars (player / stats / compare). */
function RadarCardSkeleton({ bars = 6 }: { bars?: number }) {
  return (
    <div className="rounded-[20px] bg-surface-secondary p-4">
      <Skeleton className="h-3 w-16" />
      <Skeleton className="mx-auto mt-6 size-48 rounded-full" />
      {bars > 0 && (
        <div className="mt-8 flex flex-col gap-4">
          {Array.from({ length: bars }, (_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-2 flex-1 rounded-full" />
              <Skeleton className="h-3.5 w-4" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Generic page while route code loads (no nav yet / public pages). */
export function PageSkeleton() {
  return (
    <SkeletonGroup className="mx-auto w-full max-w-[720px] px-4 pt-6">
      <SkeletonScreenHeader />
      <SkeletonList rows={7} leading="avatar" />
    </SkeletonGroup>
  );
}

/*
 * Screen bodies below go under the screen's real header: title, tabs and
 * static buttons are drawn at once, only data is a placeholder.
 */

export function DashboardSkeleton() {
  return (
    <SkeletonGroup>
      <Skeleton className="h-[200px] w-full rounded-[20px]" />
      <SectionTitleSkeleton />
      <SkeletonList rows={4} leading="avatar" trailing="chevron" />
      <SectionTitleSkeleton action />
      <SkeletonList rows={2} trailing="chevron" />
    </SkeletonGroup>
  );
}

export function GamesSkeleton() {
  return (
    <SkeletonGroup>
      <SkeletonList rows={5} leading="date" trailing="stack" />
    </SkeletonGroup>
  );
}

/** Under the real header and search field. */
export function PlayersSkeleton() {
  return (
    <SkeletonGroup>
      <SkeletonList rows={9} leading="avatar" />
    </SkeletonGroup>
  );
}

export function VenuesSkeleton() {
  return (
    <SkeletonGroup>
      <SkeletonList rows={3} trailing="round" />
    </SkeletonGroup>
  );
}

type GameTab = "players" | "teams" | "rounds";

/**
 * Game screen while it loads: real «Назад» and section tabs, placeholders for
 * the date, the money card and the tab body.
 */
export function GameDetailSkeleton({
  onBack,
  tab,
  onTab,
}: {
  onBack: () => void;
  tab: GameTab;
  onTab: (tab: GameTab) => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <IconButton label="Назад" onClick={onBack}>
            <ChevronLeft />
          </IconButton>
          <Skeleton className="size-11 rounded-full" />
        </div>
        <SkeletonGroup>
          <TitleBlock />
        </SkeletonGroup>
      </div>
      <Skeleton className="mt-4 h-[180px] w-full rounded-[20px]" />
      <Segmented
        label="Раздел игры"
        className="mt-5"
        value={tab}
        onChange={onTab}
        options={[
          { value: "players", label: "Игроки" },
          { value: "teams", label: "Команды" },
          { value: "rounds", label: "Партии" },
        ]}
      />
      <SkeletonGroup className="mt-4 flex-1">
        {tab === "players" ? (
          <>
            <div className="flex gap-2">
              <Skeleton className="h-9 w-14 rounded-full" />
              <Skeleton className="h-9 w-32 rounded-full" />
              <Skeleton className="h-9 w-28 rounded-full" />
            </div>
            <div className="mt-2">
              <SkeletonList rows={6} leading="avatar" trailing="buttons" />
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-[180px] w-full rounded-[20px]" />
            <Skeleton className="h-[140px] w-full rounded-[20px]" />
          </div>
        )}
      </SkeletonGroup>
    </>
  );
}

function PlayerHead() {
  return (
    <>
      <div className="mt-4 flex items-center gap-4">
        <Skeleton className="size-16 shrink-0 rounded-full" />
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <Skeleton className="h-6 w-44 max-w-full rounded-lg" />
          <Skeleton className="h-4 w-56 max-w-full" />
        </div>
      </div>
      <Skeleton className="mt-4 h-6 w-24 rounded-full" />
    </>
  );
}

/** Under the real «Назад» / «Редактировать» row. */
export function PlayerDetailSkeleton() {
  return (
    <SkeletonGroup>
      <PlayerHead />
      <PlayerStatsSkeleton />
    </SkeletonGroup>
  );
}

/** The stats block of the admin player card: two tiles, «Навыки» and a radar card. */
export function PlayerStatsSkeleton() {
  return (
    <SkeletonGroup>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Skeleton className="h-[76px] rounded-[20px]" />
        <Skeleton className="h-[76px] rounded-[20px]" />
      </div>
      <SectionTitleSkeleton action />
      <RadarCardSkeleton />
    </SkeletonGroup>
  );
}

/**
 * Inside PublicShell. «Ко всем игрокам», «Сравнить» and the extra actions are
 * real (the id is in the address), only the player's data waits.
 */
export function PublicPlayerSkeleton({ id, back = true, actions }: { id: string; back?: boolean; actions?: ReactNode }) {
  return (
    <div className="md:grid md:grid-cols-2 md:items-start md:gap-x-10">
      <div>
        <div className="flex items-center gap-3">
          {back && (
            <Button asChild variant="secondary" size="icon" className="shrink-0">
              <Link to="/stats" aria-label="Ко всем игрокам" title="Ко всем игрокам">
                <ChevronLeft />
              </Link>
            </Button>
          )}
          <SkeletonGroup className="flex min-w-0 flex-1 items-center gap-3">
            <Skeleton className="size-16 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-2.5">
              <Skeleton className="h-6 w-36 max-w-full rounded-lg" />
              <Skeleton className="h-4 w-24 max-w-full" />
            </div>
          </SkeletonGroup>
          <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
            <Button asChild variant="secondary" className="max-sm:size-11 max-sm:px-0">
              <Link to={`/stats/compare?a=${id}`} aria-label="Сравнить" title="Сравнить">
                <GitCompare />
                <span className="max-sm:hidden">Сравнить</span>
              </Link>
            </Button>
            {actions}
          </div>
        </div>
        <SkeletonGroup>
          <Skeleton className="mt-4 h-6 w-24 rounded-full" />
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Skeleton className="h-[76px] rounded-[20px]" />
            <Skeleton className="h-[76px] rounded-[20px]" />
          </div>
        </SkeletonGroup>
      </div>
      <SkeletonGroup>
        <SectionTitleSkeleton action />
        <RadarCardSkeleton />
      </SkeletonGroup>
    </div>
  );
}

/** Under the real header and sort pills. */
export function StatsSkeleton() {
  return (
    <SkeletonGroup>
      <SkeletonList rows={9} leading="avatar" trailing="stack" />
    </SkeletonGroup>
  );
}

/** «Кто ты?» on /me: search field and the name list. */
export function WhoListSkeleton() {
  return (
    <SkeletonGroup>
      <Skeleton className="mb-3 h-12 w-full rounded-full" />
      <SkeletonList rows={9} leading="avatar" subtitle={false} />
    </SkeletonGroup>
  );
}

/** «Игры» tab: under the real header, a section title and game cards. */
export function PublicGamesSkeleton() {
  return (
    <SkeletonGroup>
      <Skeleton className="mb-3 h-5 w-28" />
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[84px] w-full rounded-2xl" />
        ))}
      </div>
    </SkeletonGroup>
  );
}

/** Inside PublicShell, under the real «Сравнение» header. */
export function CompareSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:max-w-2xl">
        {[0, 1].map((i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-12 w-full rounded-2xl" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-4 md:grid md:grid-cols-2">
        <RadarCardSkeleton bars={0} />
        <RadarCardSkeleton bars={0} />
      </div>
    </SkeletonGroup>
  );
}

/** Public game page body (inside its brand shell). */
export function PublicGameSkeleton() {
  return (
    <SkeletonGroup>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="mt-1 flex h-10 items-center">
            <Skeleton className="h-8 w-52 rounded-xl" />
          </div>
          <div className="mt-0.5 flex h-7 items-center">
            <Skeleton className="h-4 w-28" />
          </div>
        </div>
      </div>
      <Skeleton className="mt-4 h-12 w-full rounded-2xl md:max-w-xl" />
      <div className="md:mt-2 md:grid md:grid-cols-2 md:gap-x-10">
        <div>
          <SectionTitleSkeleton action />
          <SkeletonList rows={8} leading="index" trailing="text" subtitle={false} />
        </div>
      </div>
    </SkeletonGroup>
  );
}

/** Rating page before the session arrives: real brand row, game title and «Кто ты?» list waiting. */
export function RateWhoSkeleton({ brand }: { brand: ReactNode }) {
  return (
    <SkeletonGroup>
      <div>
        {brand}
        <TitleBlock className="mt-3" />
      </div>
      {/* Loaded page has the header margin plus the section margin here. */}
      <div className="pt-5">
        <SectionTitleSkeleton />
      </div>
      <SkeletonList rows={7} leading="avatar" subtitle={false} />
    </SkeletonGroup>
  );
}

export function RatingsSkeleton() {
  return (
    <SkeletonGroup>
      <SkeletonList rows={4} trailing="text" />
    </SkeletonGroup>
  );
}

/** Under the real «Назад» and title: the game line and two submissions. */
export function RatingLogSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-4">
      {[0, 1].map((i) => (
        <div key={i} className="rounded-[20px] bg-surface-secondary p-4">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-3.5 w-20" />
          </div>
          <Skeleton className="mt-2 h-3.5 w-28" />
          {[0, 1].map((j) => (
            <div key={j} className="mt-3 rounded-2xl bg-background p-3">
              <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-6 w-10 rounded-full" />
              </div>
              <div className="mt-3 grid grid-cols-6 gap-x-1 gap-y-3">
                {Array.from({ length: 11 }, (_, k) => (
                  <div key={k} className="flex flex-col items-center gap-1">
                    <Skeleton className="h-2.5 w-7 rounded" />
                    <Skeleton className="h-4 w-4 rounded" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
    </SkeletonGroup>
  );
}

export function RatingAccessSkeleton() {
  return (
    <SkeletonGroup>
      <SkeletonList rows={4} trailing="switch" />
    </SkeletonGroup>
  );
}

export function PaymentQrSkeleton() {
  return (
    <SkeletonGroup>
      <div className="flex flex-col items-center gap-4 rounded-[20px] bg-surface-secondary p-4">
        <Skeleton className="aspect-square w-full max-w-[280px] rounded-2xl" />
        <div className="flex gap-2">
          <Skeleton className="h-11 w-32 rounded-full" />
          <Skeleton className="h-11 w-28 rounded-full" />
        </div>
      </div>
    </SkeletonGroup>
  );
}

export function ReceiptsSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-3">
      {[0, 1].map((i) => (
        <div key={i} className="flex flex-col gap-3 rounded-[20px] bg-surface-secondary p-4">
          <div className="flex justify-between gap-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-24" />
          </div>
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-[260px] w-full rounded-2xl" />
          <div className="flex gap-2">
            <Skeleton className="h-11 w-40 rounded-full" />
            <Skeleton className="h-11 w-32 rounded-full" />
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

/** Guest scoreboard page (/board/:token): heading, start button, team cards. */
export function BoardSkeleton() {
  return (
    <div className="min-h-full bg-background px-4 pb-10 pt-6">
      <SkeletonGroup className="mx-auto flex w-full max-w-lg flex-col gap-4">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-11 w-40 rounded-full" />
        <Skeleton className="mt-2 h-4 w-24" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Skeleton className="h-[200px] rounded-[20px]" />
          <Skeleton className="h-[170px] rounded-[20px]" />
        </div>
      </SkeletonGroup>
    </div>
  );
}
