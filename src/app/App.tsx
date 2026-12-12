import { Navigate, Route, Routes } from "react-router-dom";

import { useAuth } from "@/lib/auth";
import { AppLayout } from "@/components/layout/AppLayout";
import { PublicLayout } from "@/components/layout/PublicLayout";
import { PageSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { lazy } from "react";

const DashboardPage = lazy(() => import("@/pages/DashboardPage"));
const PlayersPage = lazy(() => import("@/pages/PlayersPage"));
const PlayerDetailPage = lazy(() => import("@/pages/PlayerDetailPage"));
const VenuesPage = lazy(() => import("@/pages/VenuesPage"));
const GamesPage = lazy(() => import("@/pages/GamesPage"));
const GameDetailPage = lazy(() => import("@/pages/GameDetailPage"));
const PublicGamePage = lazy(() => import("@/pages/PublicGamePage"));
const LoginPage = lazy(() => import("@/pages/LoginPage"));
const RateGamePage = lazy(() => import("@/pages/RateGamePage"));
const StatsPage = lazy(() => import("@/pages/StatsPage"));
const PublicPlayerPage = lazy(() => import("@/pages/PublicPlayerPage"));
const ComparePage = lazy(() => import("@/pages/ComparePage"));
const RatingsPage = lazy(() => import("@/pages/RatingsPage"));
const RatingLogPage = lazy(() => import("@/pages/RatingLogPage"));
const RatingAccessPage = lazy(() => import("@/pages/RatingAccessPage"));
const PaymentQrPage = lazy(() => import("@/pages/PaymentQrPage"));
const ReceiptsPage = lazy(() => import("@/pages/ReceiptsPage"));
const BoardPage = lazy(() => import("@/pages/BoardPage"));
const PublicGamesPage = lazy(() => import("@/pages/PublicGamesPage"));
const MePage = lazy(() => import("@/pages/MePage"));

/** The /ui showcase exists only in dev and mock mode; production builds drop it. */
const SHOWCASE = import.meta.env.DEV || import.meta.env.MODE === "mock";
const UiShowcasePage = SHOWCASE ? lazy(() => import("@/pages/UiShowcasePage")) : null;

export function App() {
  const { session, loading } = useAuth();

  return (
    <Routes>
      {/* The players' app: no sign-in, bottom tabs. */}
      <Route element={<PublicLayout />}>
        <Route path="/g" element={<PublicGamesPage />} />
        <Route path="/games/:id/view" element={<PublicGamePage />} />
        <Route path="/stats" element={<StatsPage />} />
        <Route path="/stats/compare" element={<ComparePage />} />
        <Route path="/stats/:id" element={<PublicPlayerPage />} />
        <Route path="/me" element={<MePage />} />
      </Route>
      {/* Full-screen flows without tabs. */}
      <Route path="/games/:id/rate" element={<RateGamePage />} />
      <Route path="/board" element={<BoardPage />} />
      <Route path="/board/:token" element={<BoardPage />} />
      {UiShowcasePage && <Route path="/ui" element={<UiShowcasePage />} />}

      {loading ? (
        <Route path="*" element={<PageSkeleton />} />
      ) : !session ? (
        <>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<Navigate to="/g" replace />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </>
      ) : (
        <Route element={<AppLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/players" element={<PlayersPage />} />
          <Route path="/players/:id" element={<PlayerDetailPage />} />
          <Route path="/venues" element={<VenuesPage />} />
          <Route path="/games" element={<GamesPage />} />
          <Route path="/games/:id" element={<GameDetailPage />} />
          <Route path="/ratings" element={<RatingsPage />} />
          <Route path="/ratings/access" element={<RatingAccessPage />} />
          <Route path="/ratings/:gameId" element={<RatingLogPage />} />
          <Route path="/qr" element={<PaymentQrPage />} />
          <Route path="/receipts" element={<ReceiptsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      )}
    </Routes>
  );
}
