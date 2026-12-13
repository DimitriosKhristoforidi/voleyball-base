import { supabase } from "@/lib/supabase";
import { todayInBishkek } from "@/lib/date";
import { NOT_GOING_STATUSES_FILTER } from "@/lib/payments";
import type {
  Game,
  GameDetail,
  GameInsert,
  GameParticipant,
  GameParticipantInsert,
  GameParticipantUpdate,
  GameStatus,
  GameTeam,
  GameTeamInsert,
  GameTeamUpdate,
  GameUpdate,
  GameWithVenue,
  ParticipantStatus,
  ParticipantWithPlayer,
  PublicGameCard,
  PublicGamesList,
  PublicGameView,
  UnpaidParticipant,
} from "@/types/domain";

export interface GamesListFilter {
  status?: GameStatus | "all";
  /** "upcoming" = today and later, "past" = strictly before today. */
  range?: "all" | "upcoming" | "past";
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

export const gamesService = {
  async list(filter: GamesListFilter = {}): Promise<GameWithVenue[]> {
    let query = supabase
      .from("games")
      .select("*, venue:venues(*)")
      .order("game_date", { ascending: false })
      .order("start_time", { ascending: false });

    if (filter.status && filter.status !== "all") {
      query = query.eq("status", filter.status);
    }

    const today = todayInBishkek();
    if (filter.range === "upcoming") {
      query = query.gte("game_date", today);
    } else if (filter.range === "past") {
      query = query.lt("game_date", today);
    }

    if (filter.dateFrom) query = query.gte("game_date", filter.dateFrom);
    if (filter.dateTo) query = query.lte("game_date", filter.dateTo);
    if (filter.limit) query = query.limit(filter.limit);

    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []) as GameWithVenue[];
  },

  /** Same as `list`, plus participants (for "collected / total" summaries). */
  async listWithParticipants(filter: GamesListFilter = {}): Promise<GameDetail[]> {
    let query = supabase
      .from("games")
      .select("*, venue:venues(*), participants:game_participants(*, player:players(*))")
      .order("game_date", { ascending: false })
      .order("start_time", { ascending: false });

    if (filter.status && filter.status !== "all") {
      query = query.eq("status", filter.status);
    }
    const today = todayInBishkek();
    if (filter.range === "upcoming") query = query.gte("game_date", today);
    else if (filter.range === "past") query = query.lt("game_date", today);
    if (filter.dateFrom) query = query.gte("game_date", filter.dateFrom);
    if (filter.dateTo) query = query.lte("game_date", filter.dateTo);
    if (filter.limit) query = query.limit(filter.limit);

    const { data, error } = await query;
    if (error) throw error;
    return ((data ?? []) as unknown as Omit<GameDetail, "teams">[]).map((g) => ({
      ...g,
      participants: g.participants ?? [],
      teams: [],
    }));
  },

  async listUpcoming(limit = 10): Promise<GameWithVenue[]> {
    const { data, error } = await supabase
      .from("games")
      .select("*, venue:venues(*)")
      .gte("game_date", todayInBishkek())
      .neq("status", "cancelled")
      .order("game_date", { ascending: true })
      .order("start_time", { ascending: true })
      .limit(limit);
    if (error) throw error;
    return (data ?? []) as GameWithVenue[];
  },

  async getById(id: string): Promise<GameWithVenue | null> {
    const { data, error } = await supabase
      .from("games")
      .select("*, venue:venues(*)")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return (data as GameWithVenue) ?? null;
  },

  /** One request (the server is far away): game, venue, participants, teams. */
  async getDetail(id: string): Promise<GameDetail | null> {
    const { data, error } = await supabase
      .from("games")
      .select(
        "*, venue:venues(*), participants:game_participants(*, player:players(*)), teams:game_teams(*, members:game_team_members(player_id, position))",
      )
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    const detail = data as unknown as Omit<GameDetail, "teams"> & {
      teams: (GameTeam & { members?: { player_id: string; position: number }[] })[];
    };
    const byCreated = (a: { created_at: string }, b: { created_at: string }) =>
      a.created_at.localeCompare(b.created_at);
    return {
      ...detail,
      participants: [...(detail.participants ?? [])].sort(byCreated),
      teams: [...(detail.teams ?? [])]
        .sort((a, b) => a.sort_order - b.sort_order || byCreated(a, b))
        .map((t) => ({
          ...t,
          members: [...(t.members ?? [])].sort((a, b) => a.position - b.position).map((m) => m.player_id),
        })),
    };
  },

  /** Public share view — works without authentication via RPC. */
  async getPublicView(id: string): Promise<PublicGameView | null> {
    const { data, error } = await supabase.rpc("get_public_game", {
      p_game_id: id,
    });
    if (error) throw error;
    if (data == null) return null;
    return parsePublicGameView(data);
  },

  /** Public «Игры» tab: upcoming and the last 20 past games. No sign-in. */
  async getPublicList(): Promise<PublicGamesList> {
    const { data, error } = await supabase.rpc("get_public_games");
    if (error) throw error;
    return parsePublicGamesList(data);
  },

  async create(payload: GameInsert): Promise<Game> {
    const { data, error } = await supabase
      .from("games")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  },

  async update(id: string, payload: GameUpdate): Promise<Game> {
    const { data, error } = await supabase
      .from("games")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase.from("games").delete().eq("id", id);
    if (error) throw error;
  },
};

function parsePublicPlayers(list: unknown): PublicGameView["players"] {
  if (!Array.isArray(list)) return [];
  return list.map((p) => {
    const row = p as Record<string, unknown>;
    return {
      full_name: String(row.full_name ?? ""),
      telegram_username: row.telegram_username != null ? String(row.telegram_username) : null,
    };
  });
}

/** Raw get_public_game JSON → view; fields an older answer lacks default to empty. */
export function parsePublicGameView(data: unknown): PublicGameView | null {
  if (!data || typeof data !== "object" || !("id" in data)) return null;
  const raw = data as Record<string, unknown>;
  const players = parsePublicPlayers(raw.players);
  const reserve = parsePublicPlayers(raw.reserve);

  let venue: PublicGameView["venue"] = null;
  if (raw.venue && typeof raw.venue === "object") {
    const v = raw.venue as Record<string, unknown>;
    venue = {
      name: String(v.name ?? ""),
      address: v.address != null ? String(v.address) : null,
      map_url: v.map_url != null ? String(v.map_url) : null,
    };
  }

  return {
    id: String(raw.id),
    title: raw.title != null ? String(raw.title) : null,
    game_date: String(raw.game_date),
    start_time: raw.start_time == null ? null : String(raw.start_time),
    end_time: raw.end_time != null ? String(raw.end_time) : null,
    status: raw.status as PublicGameView["status"],
    teams: Array.isArray(raw.teams)
      ? raw.teams.map((t) => {
          const r = t as Record<string, unknown>;
          return {
            id: String(r.id ?? ""),
            name: String(r.name ?? ""),
            color: String(r.color ?? "blue"),
            players: Array.isArray(r.players)
              ? r.players.map((p) => ({ full_name: String((p as Record<string, unknown>).full_name ?? "") }))
              : [],
          };
        })
      : [],
    rounds: Array.isArray(raw.rounds)
      ? raw.rounds.map((x) => {
          const r = x as Record<string, unknown>;
          return {
            id: String(r.id ?? ""),
            team_a_id: String(r.team_a_id ?? ""),
            team_b_id: String(r.team_b_id ?? ""),
            score_a: numOrNull(r.score_a),
            score_b: numOrNull(r.score_b),
            status: r.status === "playing" ? ("playing" as const) : ("finished" as const),
            started_at: String(r.started_at ?? ""),
          };
        })
      : [],
    rating_open: raw.rating_open === true,
    max_players:
      raw.max_players != null ? Number(raw.max_players) : null,
    venue,
    players,
    reserve,
  };
}

export const gameParticipantsService = {
  async listByGame(gameId: string): Promise<ParticipantWithPlayer[]> {
    const { data, error } = await supabase
      .from("game_participants")
      .select("*, player:players(*)")
      .eq("game_id", gameId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []) as ParticipantWithPlayer[];
  },

  /** Debts (`isUnpaidDebt`) of every non-cancelled game, past ones included. */
  async listUnpaid(): Promise<UnpaidParticipant[]> {
    const { data, error } = await supabase
      .from("game_participants")
      .select("*, player:players(*), game:games!inner(id, game_date, status, venue:venues(name))")
      .eq("has_paid", false)
      .eq("is_billable", true)
      .not("status", "in", NOT_GOING_STATUSES_FILTER)
      .neq("game.status", "cancelled")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return ((data ?? []) as unknown as UnpaidParticipant[]).sort((a, b) =>
      b.game.game_date.localeCompare(a.game.game_date),
    );
  },

  async add(payload: GameParticipantInsert): Promise<GameParticipant> {
    const { data, error } = await supabase
      .from("game_participants")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  },

  async addMany(
    gameId: string,
    playerIds: string[],
    status: ParticipantStatus = "invited",
    /** Row ids made on the device, so the rows can be shown before the insert. */
    ids?: string[],
  ): Promise<void> {
    if (playerIds.length === 0) return;
    const rows = playerIds.map<GameParticipantInsert>((player_id, i) => ({
      ...(ids?.[i] ? { id: ids[i] } : {}),
      game_id: gameId,
      player_id,
      status,
    }));
    const { error } = await supabase.from("game_participants").insert(rows);
    if (error) throw error;
  },

  async update(
    id: string,
    payload: GameParticipantUpdate,
  ): Promise<GameParticipant> {
    const { data, error } = await supabase
      .from("game_participants")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  },

  async remove(id: string): Promise<void> {
    const { error } = await supabase
      .from("game_participants")
      .delete()
      .eq("id", id);
    if (error) throw error;
  },
};

export const teamsService = {
  async listByGame(gameId: string): Promise<GameTeam[]> {
    const { data, error } = await supabase
      .from("game_teams")
      .select("*")
      .eq("game_id", gameId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []) as GameTeam[];
  },

  async create(payload: GameTeamInsert): Promise<GameTeam> {
    const { data, error } = await supabase
      .from("game_teams")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  },

  async update(id: string, payload: GameTeamUpdate): Promise<GameTeam> {
    const { data, error } = await supabase
      .from("game_teams")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  },

  /**
   * New teams with their players (the split, a copy, an empty team) in one
   * transaction: a lost connection can't leave empty teams behind.
   */
  async createMany(
    gameId: string,
    teams: { name: string; color: string; sort_order: number; member_ids: string[] }[],
  ): Promise<GameTeam[]> {
    if (teams.length === 0) return [];
    const { data, error } = await supabase.rpc("create_teams", { p_game_id: gameId, p_teams: teams });
    if (error) throw error;
    return (data ?? []) as GameTeam[];
  },

  async addMember(teamId: string, playerId: string): Promise<void> {
    const { error } = await supabase
      .from("game_team_members")
      .upsert({ team_id: teamId, player_id: playerId }, { onConflict: "team_id,player_id", ignoreDuplicates: true });
    if (error) throw error;
  },

  async removeMember(teamId: string, playerId: string): Promise<void> {
    const { error } = await supabase
      .from("game_team_members")
      .delete()
      .eq("team_id", teamId)
      .eq("player_id", playerId);
    if (error) throw error;
  },

  /** Delete a team (its member rows go with it). A team that played can't go. */
  async remove(id: string): Promise<void> {
    const { error } = await supabase.from("game_teams").delete().eq("id", id);
    if (error) throw error;
  },
};

const numOrNull = (v: unknown): number | null => (v == null || v === "" ? null : Number(v));
const strOrNull = (v: unknown): string | null => (v == null ? null : String(v));

function parsePublicGameCard(raw: unknown): PublicGameCard | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.id == null) return null;
  const p = r.playing && typeof r.playing === "object" ? (r.playing as Record<string, unknown>) : null;
  return {
    id: String(r.id),
    title: strOrNull(r.title),
    game_date: String(r.game_date ?? ""),
    start_time: strOrNull(r.start_time),
    end_time: strOrNull(r.end_time),
    status: String(r.status ?? "planned") as GameStatus,
    venue_name: strOrNull(r.venue_name),
    going: Number(r.going ?? 0),
    max_players: numOrNull(r.max_players),
    playing: p
      ? { team_a: String(p.team_a ?? ""), team_b: String(p.team_b ?? ""), score_a: numOrNull(p.score_a), score_b: numOrNull(p.score_b) }
      : null,
  };
}

/** Raw get_public_games JSON → typed lists; anything malformed is dropped. */
export function parsePublicGamesList(data: unknown): PublicGamesList {
  const raw = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const list = (v: unknown) =>
    Array.isArray(v) ? v.map(parsePublicGameCard).filter((c): c is PublicGameCard => c != null) : [];
  return { upcoming: list(raw.upcoming), past: list(raw.past) };
}
