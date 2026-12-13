/* While a page's code loads: the real title of a known screen, a list placeholder under it. */
import { useLocation } from "react-router-dom";
import { ScreenHeader, SkeletonGroup, SkeletonList, SkeletonScreenHeader } from "@/components/ui";

/** Screens whose title doesn't depend on data. */
const TITLES: Record<string, string> = {
  "/": "Главная",
  "/games": "Игры",
  "/players": "Игроки",
  "/venues": "Площадки",
  "/ratings": "Оценки",
  "/g": "Игры",
  "/stats": "Статистика",
  "/stats/compare": "Сравнение",
};

export function RouteFallback({ className, rows = 7 }: { className?: string; rows?: number }) {
  const title = TITLES[useLocation().pathname];
  return (
    <div className={className}>
      {title ? <ScreenHeader title={title} /> : null}
      <SkeletonGroup>
        {!title && <SkeletonScreenHeader />}
        <SkeletonList rows={rows} leading="avatar" />
      </SkeletonGroup>
    </div>
  );
}
