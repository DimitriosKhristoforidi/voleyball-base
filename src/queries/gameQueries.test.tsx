// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { makeTestQueryClient } from "@/test/queryWrapper";
import { qk } from "./keys";
import type { GameDetail, GameRound } from "@/types/domain";

const svc = vi.hoisted(() => ({
  getDetail: vi.fn(),
  update: vi.fn(),
  addMany: vi.fn(),
  addMember: vi.fn(),
  removeMember: vi.fn(),
  list: vi.fn(),
  listEffectiveSkills: vi.fn(),
  listByGame: vi.fn(),
}));

vi.mock("@/services/gamesService", () => ({
  gamesService: { getDetail: svc.getDetail },
  gameParticipantsService: { update: svc.update, addMany: svc.addMany },
  teamsService: { addMember: svc.addMember, removeMember: svc.removeMember },
}));
vi.mock("@/services/playersService", () => ({
  playersService: { list: svc.list, listEffectiveSkills: svc.listEffectiveSkills },
}));
vi.mock("@/services/roundsService", () => ({ roundsService: { listByGame: svc.listByGame } }));

import { roundsRefetchInterval, setRoundScore, useFreshGame, useGameDetail, usePatchParticipant, useToggleMember } from "./gameQueries";

function deferred<T = void>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const game = (): GameDetail =>
  ({
    id: "g1",
    participants: [
      { id: "a", status: "confirmed", team_id: null },
      { id: "b", status: "confirmed", team_id: null },
    ],
    teams: [{ id: "t1", members: ["pa"] }],
  }) as unknown as GameDetail;

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const statusOf = (pid: string) =>
  client.getQueryData<GameDetail>(qk.game("g1"))!.participants.find((p) => p.id === pid)!.status;

beforeEach(() => {
  vi.clearAllMocks();
  client = makeTestQueryClient();
  client.setQueryData(qk.game("g1"), game());
  svc.getDetail.mockResolvedValue(game());
});
afterEach(cleanup);

describe("usePatchParticipant.add", () => {
  const player = { id: "pz", full_name: "Зарина" } as never;
  const ids = () => client.getQueryData<GameDetail>(qk.game("g1"))!.participants.map((p) => p.player_id ?? p.id);

  it("shows new rows before the insert, with the same ids it sends", () => {
    svc.addMany.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => usePatchParticipant("g1"), { wrapper });
    act(() => void result.current.add([player]));
    const row = client.getQueryData<GameDetail>(qk.game("g1"))!.participants.at(-1)!;
    expect(row.player_id).toBe("pz");
    expect(row.status).toBe("invited");
    expect(svc.addMany).toHaveBeenCalledWith("g1", ["pz"], "invited", [row.id]);
  });

  it("a tap on a new row waits for its insert", async () => {
    const insert = deferred();
    svc.addMany.mockReturnValue(insert.promise);
    svc.update.mockResolvedValue({});
    const { result } = renderHook(() => usePatchParticipant("g1"), { wrapper });
    act(() => void result.current.add([player]));
    const rowId = client.getQueryData<GameDetail>(qk.game("g1"))!.participants.at(-1)!.id;
    act(() => result.current.patch(rowId, { status: "attended" }));
    expect(svc.update).not.toHaveBeenCalled();
    await act(async () => insert.resolve());
    await waitFor(() => expect(svc.update).toHaveBeenCalledWith(rowId, { status: "attended" }));
  });

  it("removes the rows and rejects when the insert fails", async () => {
    svc.addMany.mockRejectedValue(new Error("нет сети"));
    const { result } = renderHook(() => usePatchParticipant("g1"), { wrapper });
    let failure: unknown;
    await act(async () => {
      await result.current.add([player]).catch((e: unknown) => (failure = e));
    });
    expect((failure as Error).message).toBe("нет сети");
    expect(ids()).not.toContain("pz");
  });
});

describe("usePatchParticipant", () => {
  it("shows the tap before the server answers", () => {
    svc.update.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => usePatchParticipant("g1"), { wrapper });
    act(() => result.current.patch("a", { status: "attended" }));
    expect(statusOf("a")).toBe("attended");
    expect(svc.update).toHaveBeenCalledWith("a", { status: "attended" });
  });

  it("double tap keeps the last state", async () => {
    const first = deferred();
    const second = deferred();
    svc.update.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => usePatchParticipant("g1"), { wrapper });
    act(() => result.current.patch("a", { status: "attended" }));
    act(() => result.current.patch("a", { status: "confirmed" }));
    await act(async () => second.resolve());
    expect(statusOf("a")).toBe("confirmed");
    first.reject(new Error("late failure"));
    await act(async () => {});
    expect(statusOf("a")).toBe("confirmed");
  });

  it("same-row writes reach the server in tap order", async () => {
    const first = deferred();
    svc.update.mockReturnValueOnce(first.promise).mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => usePatchParticipant("g1"), { wrapper });
    act(() => result.current.patch("a", { status: "attended" }));
    act(() => result.current.patch("a", { status: "confirmed" }));
    expect(statusOf("a")).toBe("confirmed");
    expect(svc.update).toHaveBeenCalledTimes(1);
    await act(async () => first.resolve());
    expect(svc.update).toHaveBeenCalledTimes(2);
    expect(svc.update).toHaveBeenLastCalledWith("a", { status: "confirmed" });
  });

  it("rollback touches only the failed row", async () => {
    const a = deferred();
    svc.update.mockImplementation((pid: string) => (pid === "a" ? a.promise : Promise.resolve()));
    svc.getDetail.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => usePatchParticipant("g1"), { wrapper });
    act(() => result.current.patch("a", { status: "attended" }));
    act(() => result.current.patch("b", { status: "attended" }));
    await act(async () => a.reject(new Error("нет сети")));
    expect(statusOf("a")).toBe("confirmed");
    expect(statusOf("b")).toBe("attended");
    expect(Object.keys(result.current.rowErrors)).toEqual(["a"]);
    expect(result.current.rowErrors.a.message).toBe("нет сети");
  });

  it("success marks game lists stale without fetching them", async () => {
    svc.update.mockResolvedValue(undefined);
    client.setQueryData(["games", "upcoming"], []);
    client.setQueryData(["dashboard"], {});
    const { result } = renderHook(() => usePatchParticipant("g1"), { wrapper });
    act(() => result.current.patch("a", { status: "attended" }));
    await waitFor(() => expect(client.getQueryState(["games", "upcoming"])?.isInvalidated).toBe(true));
    expect(client.getQueryState(["dashboard"])?.isInvalidated).toBe(true);
  });

  it("success refetches only the game", async () => {
    svc.update.mockResolvedValue(undefined);
    const { result } = renderHook(
      () => {
        useGameDetail("g1");
        return usePatchParticipant("g1");
      },
      { wrapper },
    );
    act(() => result.current.patch("a", { status: "attended" }));
    await waitFor(() => expect(svc.getDetail).toHaveBeenCalledTimes(1));
    expect(svc.list).not.toHaveBeenCalled();
    expect(svc.listEffectiveSkills).not.toHaveBeenCalled();
    expect(svc.listByGame).not.toHaveBeenCalled();
  });
});

describe("useGameDetail", () => {
  it("keeps cached game on refetch error", async () => {
    svc.getDetail.mockRejectedValue(new Error("timeout"));
    const { result } = renderHook(() => useGameDetail("g1"), { wrapper });
    await act(async () => {
      await client.refetchQueries({ queryKey: qk.game("g1") });
    });
    expect(result.current.data?.id).toBe("g1");
  });
});

describe("useToggleMember", () => {
  const membersOf = () => client.getQueryData<GameDetail>(qk.game("g1"))!.teams[0].members;

  it("adds and removes at once, rolls back on error", async () => {
    const add = deferred();
    svc.addMember.mockReturnValue(add.promise);
    svc.removeMember.mockResolvedValue(undefined);
    svc.getDetail.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useToggleMember("g1"), { wrapper });
    let done!: Promise<void>;
    act(() => {
      done = result.current("t1", "pb", true);
    });
    expect(membersOf()).toEqual(["pa", "pb"]);
    expect(svc.addMember).toHaveBeenCalledWith("t1", "pb");
    add.reject(new Error("fail"));
    await act(async () => {
      await expect(done).rejects.toThrow("fail");
    });
    expect(membersOf()).toEqual(["pa"]);
    await act(async () => {
      await result.current("t1", "pa", false);
    });
    expect(membersOf()).toEqual([]);
    expect(svc.removeMember).toHaveBeenCalledWith("t1", "pa");
  });
});

describe("useFreshGame", () => {
  it("waits for server data once after opening, then uses the cache", async () => {
    const fresh = { ...game(), title: "new" } as unknown as GameDetail;
    svc.getDetail.mockResolvedValue(fresh);
    const { result } = renderHook(() => useFreshGame("g1"), { wrapper });
    let got: GameDetail | null = null;
    await act(async () => {
      got = await result.current();
    });
    expect((got as unknown as { title: string }).title).toBe("new");
    const calls = svc.getDetail.mock.calls.length;
    await act(async () => {
      await result.current();
    });
    expect(svc.getDetail.mock.calls.length).toBe(calls);
  });
});

describe("roundsRefetchInterval", () => {
  it("polls every 5 s only while a round is playing", () => {
    expect(roundsRefetchInterval([])).toBe(false);
    expect(roundsRefetchInterval(undefined)).toBe(false);
    expect(roundsRefetchInterval([{ status: "finished" } as never])).toBe(false);
    expect(roundsRefetchInterval([{ status: "playing" } as never])).toBe(5000);
  });
});

describe("setRoundScore", () => {
  it("puts the board's score into the cached rounds of the game", () => {
    const client = makeTestQueryClient();
    const r = { id: "r1", score_a: 3, score_b: 2, status: "playing" } as GameRound;
    const other = { id: "r0", score_a: 25, score_b: 20, status: "finished" } as GameRound;
    client.setQueryData(qk.rounds("g1"), [other, r]);
    setRoundScore(client, "g1", "r1", 10, 8);
    const rounds = client.getQueryData<GameRound[]>(qk.rounds("g1"))!;
    expect(rounds.map((x) => [x.id, x.score_a, x.score_b])).toEqual([["r0", 25, 20], ["r1", 10, 8]]);
  });
});

describe("writes of one game share one counter", () => {
  it("a finished tap does not refetch the game while a team change is still saving", async () => {
    const tapWrite = deferred();
    const teamWrite = deferred();
    svc.update.mockReturnValue(tapWrite.promise);
    svc.addMember.mockReturnValue(teamWrite.promise);
    const { result } = renderHook(() => ({ game: useGameDetail("g1"), rows: usePatchParticipant("g1"), toggle: useToggleMember("g1") }), { wrapper });
    act(() => result.current.rows.patch("a", { status: "attended" }));
    act(() => void result.current.toggle("t1", "pb", true));
    svc.getDetail.mockClear();
    await act(async () => tapWrite.resolve());
    expect(svc.getDetail).not.toHaveBeenCalled();
    await act(async () => teamWrite.resolve());
    await waitFor(() => expect(svc.getDetail).toHaveBeenCalledTimes(1));
  });
});
