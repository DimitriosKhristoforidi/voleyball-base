/** /stats/:id — public player profile: skills vs group, attendance, rounds. No login. */
import { PublicPlayerSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { usePublicPlayer } from "@/queries/publicQueries";
import { Link, useParams } from "react-router-dom";
import { UserX } from "lucide-react";
import { Banner, Button, EmptyState } from "@/components/ui";
import { PublicShell } from "@/components/layout/PublicShell";
import { PublicPlayerView } from "@/components/players/PublicPlayerView";
import type { PublicPlayer } from "@/types/domain";

export default function PublicPlayerPage() {
  const { id = "" } = useParams<{ id: string }>();
  const playerQuery = usePublicPlayer(id);
  const player: PublicPlayer | null | undefined = playerQuery.data;
  const error =
    player === undefined && playerQuery.error
      ? playerQuery.error instanceof Error
        ? playerQuery.error.message
        : "Не удалось загрузить"
      : null;

  if (error) return <PublicShell><Banner tone="danger">{error}</Banner></PublicShell>;
  if (player === undefined) return <PublicShell><PublicPlayerSkeleton id={id} /></PublicShell>;
  if (player === null) {
    return (
      <PublicShell>
        <EmptyState title="Игрок не найден" icon={UserX} action={<Button asChild><Link to="/stats">Ко всем игрокам</Link></Button>} />
      </PublicShell>
    );
  }

  return (
    <PublicShell>
      <PublicPlayerView player={player} />
    </PublicShell>
  );
}
