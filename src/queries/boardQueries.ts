import { useQuery } from "@tanstack/react-query";
import { BoardClosedError, boardService } from "@/services/boardService";
import { qk } from "./keys";

/** The evening behind a scoreboard link, refreshed every 5 s while shown. */
export function useBoard(token: string, opts: { live?: boolean } = {}) {
  const live = opts.live ?? true;
  return useQuery({
    queryKey: qk.board(token),
    queryFn: () => boardService.get(token),
    refetchInterval: live ? 5000 : false,
    retry: (count, err) => !(err instanceof BoardClosedError) && count < 1,
  });
}
