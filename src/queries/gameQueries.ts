import { useCallback, useRef, useState } from "react";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { gameParticipantsService, gamesService, teamsService } from "@/services/gamesService";
import { playersService } from "@/services/playersService";
import { roundsService } from "@/services/roundsService";
import { defaultBillableForStatus } from "@/lib/payments";
import { qk } from "./keys";
import type {
  EffectiveSkillsRow,
  GameDetail,
  GameParticipantUpdate,
  GameRound,
  ParticipantStatus,
  ParticipantWithPlayer,
  Player,
  SkillValues,
} from "@/types/domain";

export function useGameDetail(id: string) {
  return useQuery({ queryKey: qk.game(id), queryFn: () => gamesService.getDetail(id) });
}

export function useActivePlayers() {
  return useQuery({
    queryKey: qk.activePlayers,
    queryFn: () => playersService.list({ onlyActive: true }),
  });
}

const toSkillsMap = (rows: EffectiveSkillsRow[]) =>
  new Map<string, SkillValues>(rows.map((r) => [r.player_id, r.skills]));

/** Rows are cached (they persist as JSON); the page gets a ready map. */
export function useEffectiveSkills() {
  return useQuery({
    queryKey: qk.effectiveSkills,
    queryFn: () => playersService.listEffectiveSkills().catch(() => [] as EffectiveSkillsRow[]),
    select: toSkillsMap,
  });
}

/** Live score: poll every 5 s while a round is playing, otherwise not at all. */
export function roundsRefetchInterval(rounds?: GameRound[]): number | false {
  return rounds?.some((r) => r.status === "playing") ? 5000 : false;
}

export function useRounds(gameId: string, opts: { live?: boolean } = {}) {
  const live = opts.live ?? true;
  return useQuery({
    queryKey: qk.rounds(gameId),
    // Rounds are extra: an old server without them still opens the game.
    queryFn: () => roundsService.listByGame(gameId).catch(() => [] as GameRound[]),
    refetchInterval: (q) => (live ? roundsRefetchInterval(q.state.data) : false),
  });
}

/** Token of the game's scoreboard link (null: none issued yet). */
export function useBoardLink(gameId: string) {
  return useQuery({
    queryKey: qk.boardLink(gameId),
    queryFn: () => roundsService.getBoardLink(gameId),
  });
}

/** Issues a new link (the old one stops working) and puts it in the cache. */
export function useIssueBoardLink(gameId: string) {
  const client = useQueryClient();
  return async () => {
    const token = await roundsService.issueBoardLink(gameId);
    client.setQueryData(qk.boardLink(gameId), token);
    return token;
  };
}

/**
 * Refetches the open game (one request). Game lists and the home screen only
 * get marked stale: they refetch when shown again, not now.
 */
export const invalidateGame = (client: QueryClient, gameId: string) => {
  void client.invalidateQueries({ queryKey: qk.all.games, refetchType: "none" });
  void client.invalidateQueries({ queryKey: qk.dashboard, refetchType: "none" });
  return client.invalidateQueries({ queryKey: qk.game(gameId) });
};

/**
 * The game as the server has it now: waits for one fetch after the screen
 * opened (the cache may be a day old), then answers from the cache at once.
 * Used where a tap writes a computed value, like the amount paid.
 */
export function useFreshGame(gameId: string) {
  const client = useQueryClient();
  const { isFetchedAfterMount } = useGameDetail(gameId);
  const confirmed = useRef(false);
  if (isFetchedAfterMount) confirmed.current = true;
  return useCallback(async (): Promise<GameDetail | null> => {
    if (confirmed.current) return client.getQueryData<GameDetail | null>(qk.game(gameId)) ?? null;
    const fresh = await client.fetchQuery({
      queryKey: qk.game(gameId),
      queryFn: () => gamesService.getDetail(gameId),
      staleTime: 0,
    });
    confirmed.current = true;
    return fresh;
  }, [client, gameId]);
}

export const invalidateRounds = (client: QueryClient, gameId: string) =>
  client.invalidateQueries({ queryKey: qk.rounds(gameId) });

type Fields = Partial<ParticipantWithPlayer>;

function patchRows(client: QueryClient, gameId: string, changes: Map<string, Fields>) {
  client.setQueryData<GameDetail | null>(qk.game(gameId), (g) =>
    g
      ? {
          ...g,
          participants: g.participants.map((p) =>
            changes.has(p.id) ? { ...p, ...changes.get(p.id) } : p,
          ),
        }
      : g,
  );
}

function currentFields(client: QueryClient, gameId: string, pid: string, keys: string[]): Fields {
  const row = client.getQueryData<GameDetail | null>(qk.game(gameId))?.participants.find((p) => p.id === pid);
  const before: Record<string, unknown> = {};
  for (const k of keys) before[k] = row?.[k as keyof ParticipantWithPlayer];
  return before as Fields;
}

/**
 * Writes queue per game: the screen changes at once, and the game is fetched
 * again (one request) only after the last write of a burst has settled.
 */
const pendingWrites = new WeakMap<QueryClient, Map<string, number>>();

function pendingOf(client: QueryClient): Map<string, number> {
  let m = pendingWrites.get(client);
  if (!m) pendingWrites.set(client, (m = new Map()));
  return m;
}

function useGameWrites(gameId: string) {
  const client = useQueryClient();
  // One counter per game for every hook (roster taps, team changes): a refetch
  // while another write is unsaved would briefly undo it on screen.
  return useCallback(
    async <T,>(write: () => Promise<T>): Promise<T> => {
      const pending = pendingOf(client);
      pending.set(gameId, (pending.get(gameId) ?? 0) + 1);
      try {
        return await write();
      } finally {
        const left = (pending.get(gameId) ?? 1) - 1;
        if (left > 0) pending.set(gameId, left);
        else {
          pending.delete(gameId);
          void invalidateGame(client, gameId);
        }
      }
    },
    [client, gameId],
  );
}

export type RowErrors = Record<string, { message: string; retry: () => void }>;

export function usePatchParticipant(gameId: string) {
  const client = useQueryClient();
  const track = useGameWrites(gameId);
  const [rowErrors, setRowErrors] = useState<RowErrors>({});
  const taps = useRef(new Map<string, number>());
  // Writes to one row go out one after another, so the server ends up with
  // the last tap even when two requests would race.
  const chains = useRef(new Map<string, Promise<unknown>>());

  const patch = useCallback(
    (pid: string, payload: GameParticipantUpdate, optimistic: Fields = payload as Fields) => {
      setRowErrors((cur) => {
        if (!cur[pid]) return cur;
        const next = { ...cur };
        delete next[pid];
        return next;
      });
      const tap = (taps.current.get(pid) ?? 0) + 1;
      taps.current.set(pid, tap);
      void client.cancelQueries({ queryKey: qk.game(gameId) });
      const before = currentFields(client, gameId, pid, Object.keys(optimistic));
      patchRows(client, gameId, new Map([[pid, optimistic]]));

      const prev = chains.current.get(pid);
      const write: Promise<unknown> = prev
        ? prev.catch(() => undefined).then(() => gameParticipantsService.update(pid, payload))
        : gameParticipantsService.update(pid, payload);
      chains.current.set(pid, write);
      void write
        .catch(() => undefined)
        .then(() => {
          if (chains.current.get(pid) === write) chains.current.delete(pid);
        });

      void track(() => write).catch((err: unknown) => {
        // A newer tap on the same row already decided what the row shows.
        if (taps.current.get(pid) !== tap) return;
        patchRows(client, gameId, new Map([[pid, before]]));
        setRowErrors((cur) => ({
          ...cur,
          [pid]: {
            message: err instanceof Error ? err.message : "Ошибка обновления",
            retry: () => patch(pid, payload, optimistic),
          },
        }));
      });
    },
    [client, gameId, track],
  );

  /**
   * Adds players to the game: the rows are on screen at once (ids made here),
   * the insert goes in the background. A tap on a new row waits for its
   * insert. On error the rows go away and the promise rejects.
   */
  const add = useCallback(
    (players: Player[], status: ParticipantStatus = "invited"): Promise<void> => {
      if (players.length === 0) return Promise.resolve();
      void client.cancelQueries({ queryKey: qk.game(gameId) });
      const now = new Date().toISOString();
      const rows: ParticipantWithPlayer[] = players.map((player) => ({
        id: crypto.randomUUID(),
        game_id: gameId,
        player_id: player.id,
        status,
        has_paid: false,
        paid_amount: null,
        payment_method: null,
        is_billable: defaultBillableForStatus(status),
        played_minutes: null,
        attendance_note: null,
        payment_note: null,
        waitlisted_at: null,
        created_at: now,
        updated_at: now,
        player,
      }));
      const ids = new Set(rows.map((r) => r.id));
      client.setQueryData<GameDetail | null>(qk.game(gameId), (g) =>
        g ? { ...g, participants: [...g.participants, ...rows] } : g,
      );
      const insert = gameParticipantsService.addMany(
        gameId,
        rows.map((r) => r.player_id),
        status,
        rows.map((r) => r.id),
      );
      for (const id of ids) chains.current.set(id, insert);
      void insert
        .catch(() => undefined)
        .then(() => {
          for (const id of ids) if (chains.current.get(id) === insert) chains.current.delete(id);
        });
      return track(() => insert).catch((err: unknown) => {
        client.setQueryData<GameDetail | null>(qk.game(gameId), (g) =>
          g ? { ...g, participants: g.participants.filter((p) => !ids.has(p.id)) } : g,
        );
        throw err;
      });
    },
    [client, gameId, track],
  );

  return { patch, add, rowErrors };
}

/**
 * Puts a player into a team or takes them out: on screen at once, saved in the
 * background; rejects (after rollback) on error.
 */
export function useToggleMember(gameId: string) {
  const client = useQueryClient();
  const track = useGameWrites(gameId);
  return useCallback(
    async (teamId: string, playerId: string, on: boolean) => {
      void client.cancelQueries({ queryKey: qk.game(gameId) });
      const setMember = (present: boolean) =>
        client.setQueryData<GameDetail | null>(qk.game(gameId), (g) =>
          g
            ? {
                ...g,
                teams: g.teams.map((t) =>
                  t.id !== teamId
                    ? t
                    : {
                        ...t,
                        members: present
                          ? t.members.includes(playerId)
                            ? t.members
                            : [...t.members, playerId]
                          : t.members.filter((id) => id !== playerId),
                      },
                ),
              }
            : g,
        );
      setMember(on);
      try {
        await track(() =>
          on ? teamsService.addMember(teamId, playerId) : teamsService.removeMember(teamId, playerId),
        );
      } catch (err) {
        setMember(!on);
        throw err;
      }
    },
    [client, gameId, track],
  );
}

/** The board's last score into the cached rounds, before the refetch lands. */
export function setRoundScore(client: QueryClient, gameId: string, roundId: string, a: number, b: number) {
  client.setQueryData<GameRound[]>(qk.rounds(gameId), (rounds) =>
    rounds?.map((r) => (r.id === roundId ? { ...r, score_a: a, score_b: b } : r)),
  );
}
