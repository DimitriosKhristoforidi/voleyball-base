import type * as Real from "../services/gamesService";
import { todayInBishkek } from "@/lib/date";
import { defaultBillableForStatus, isGoing, isUnpaidDebt } from "@/lib/payments";
import type {
  Game,
  GameDetail,
  GameParticipant,
  GameTeam,
  GameWithVenue,
  ParticipantWithPlayer,
  PublicGameCard,
  PublicGameView,
} from "@/types/domain";
import { db, sleep, uid } from "./data";
import { mockRounds } from "./roundsService";
import { ratingWindow } from "@/lib/ratingWindow";

export type GamesListFilter = Real.GamesListFilter;

const NOW = () => new Date().toISOString();

/** Same as SQL: a round is live only on its evening (game day or the night after). */
function isLiveEvening(gameDate: string, today: string): boolean {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return gameDate >= d.toISOString().slice(0, 10);
}

function withVenue(g: Game): GameWithVenue {
  return { ...g, venue: db.venues.find((v) => v.id === g.venue_id) ?? null };
}

function withPlayer(p: GameParticipant): ParticipantWithPlayer {
  return { ...p, player: db.players.find((x) => x.id === p.player_id)! };
}

function byDateDesc(a: Game, b: Game) {
  return (b.game_date + b.start_time).localeCompare(a.game_date + a.start_time);
}

function filterGames(filter: GamesListFilter = {}): Game[] {
  const today = todayInBishkek();
  let list = [...db.games].sort(byDateDesc);
  if (filter.status && filter.status !== "all")
    list = list.filter((g) => g.status === filter.status);
  if (filter.range === "upcoming") list = list.filter((g) => g.game_date >= today);
  if (filter.range === "past") list = list.filter((g) => g.game_date < today);
  if (filter.dateFrom) list = list.filter((g) => g.game_date >= filter.dateFrom!);
  if (filter.dateTo) list = list.filter((g) => g.game_date <= filter.dateTo!);
  if (filter.limit) list = list.slice(0, filter.limit);
  return list;
}

function detail(g: Game): GameDetail {
  return {
    ...withVenue(g),
    participants: db.participants
      .filter((p) => p.game_id === g.id)
      .map(withPlayer),
    teams: db.teams
      .filter((t) => t.game_id === g.id)
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((t) => ({
        ...t,
        members: db.teamMembers.filter((m) => m.team_id === t.id).map((m) => m.player_id),
      })),
  };
}

export const gamesService: typeof Real.gamesService = {
  async list(filter = {}) {
    await sleep();
    return filterGames(filter).map(withVenue);
  },
  async listWithParticipants(filter = {}) {
    await sleep();
    return filterGames(filter).map((g) => ({ ...detail(g), teams: [] }));
  },
  async listUpcoming(limit = 10) {
    await sleep();
    const today = todayInBishkek();
    return [...db.games]
      .filter((g) => g.game_date >= today && g.status !== "cancelled")
      .sort((a, b) => byDateDesc(b, a))
      .slice(0, limit)
      .map(withVenue);
  },
  async getById(id) {
    await sleep();
    const g = db.games.find((x) => x.id === id);
    return g ? withVenue(g) : null;
  },
  async getDetail(id) {
    await sleep();
    const g = db.games.find((x) => x.id === id);
    return g ? detail(g) : null;
  },
  async getPublicList() {
    await sleep();
    const today = todayInBishkek();
    const card = (g: Game): PublicGameCard => {
      const live = isLiveEvening(g.game_date, today)
        ? mockRounds.find((r) => r.game_id === g.id && r.status === "playing")
        : undefined;
      const teamName = (tid: string) => db.teams.find((t) => t.id === tid)?.name ?? "";
      return {
        id: g.id,
        title: g.title,
        game_date: g.game_date,
        start_time: g.start_time,
        end_time: g.end_time,
        status: g.status,
        venue_name: db.venues.find((v) => v.id === g.venue_id)?.name ?? null,
        going: db.participants.filter((p) => p.game_id === g.id && isGoing(p.status)).length,
        max_players: g.max_players,
        playing: live
          ? { team_a: teamName(live.team_a_id), team_b: teamName(live.team_b_id), score_a: live.score_a, score_b: live.score_b }
          : null,
      };
    };
    // Like SQL: by date, then time; a game without a time is last within its date both ways.
    const time = (g: Game, none: string) => g.start_time ?? none;
    const asc = (a: Game, b: Game) => a.game_date.localeCompare(b.game_date) || time(a, "99").localeCompare(time(b, "99"));
    const desc = (a: Game, b: Game) => b.game_date.localeCompare(a.game_date) || time(b, "").localeCompare(time(a, ""));
    return {
      upcoming: db.games.filter((g) => g.game_date >= today).sort(asc).map(card),
      past: db.games.filter((g) => g.game_date < today).sort(desc).slice(0, 20).map(card),
    };
  },
  async getPublicView(id): Promise<PublicGameView | null> {
    await sleep();
    const g = db.games.find((x) => x.id === id);
    if (!g) return null;
    const d = detail(g);
    return {
      id: g.id,
      title: g.title,
      game_date: g.game_date,
      start_time: g.start_time,
      end_time: g.end_time,
      status: g.status,
      max_players: g.max_players,
      venue: d.venue
        ? { name: d.venue.name, address: d.venue.address, map_url: d.venue.map_url }
        : null,
      players: d.participants
        .filter((p) => isGoing(p.status))
        .map((p) => ({
          full_name: p.player.full_name,
          telegram_username: p.player.telegram_username,
        })),
      reserve: d.participants
        .filter((p) => p.status === "waitlist")
        .sort((a, b) => (a.waitlisted_at ?? "").localeCompare(b.waitlisted_at ?? ""))
        .map((p) => ({ full_name: p.player.full_name, telegram_username: p.player.telegram_username })),
      teams: db.teams
        .filter((t) => t.game_id === g.id)
        .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
        .map((t) => ({
          id: t.id,
          name: t.name,
          color: t.color,
          players: db.teamMembers
            .filter((m) => m.team_id === t.id)
            .filter((m) => db.participants.some((p) => p.game_id === g.id && p.player_id === m.player_id && p.status === "attended"))
            .map((m) => ({ full_name: db.players.find((x) => x.id === m.player_id)?.full_name ?? "" })),
        })),
      rounds: mockRounds
        .filter((r) => r.game_id === g.id && (r.status === "finished" || isLiveEvening(g.game_date, todayInBishkek())))
        .sort((a, b) => a.started_at.localeCompare(b.started_at))
        .map((r) => ({
          id: r.id,
          team_a_id: r.team_a_id,
          team_b_id: r.team_b_id,
          score_a: r.score_a,
          score_b: r.score_b,
          status: r.status,
          started_at: r.started_at,
        })),
      rating_open: ratingWindow(g, todayInBishkek()) === "open",
    };
  },
  async create(payload) {
    await sleep();
    const g: Game = {
      id: uid("game"),
      title: null,
      end_time: null,
      status: "planned",
      venue_id: null,
      total_cost: null,
      cost_source: "manual",
      max_players: null,
      notes: null,
      price_per_player: null,
      telegram_reminder_sent_at: null,
      created_at: NOW(),
      updated_at: NOW(),
      ...payload,
    } as Game;
    db.games.push(g);
    return g;
  },
  async update(id, payload) {
    await sleep();
    const g = db.games.find((x) => x.id === id)!;
    const oldMax = g.max_players;
    Object.assign(g, payload, { updated_at: NOW() });
    // As the games_promote_waitlist trigger (date check simplified).
    if ("max_players" in payload && g.max_players !== oldMax && g.status !== "cancelled"
        && g.game_date >= todayInBishkek()
        && (g.max_players == null || g.max_players > (oldMax ?? 0))) {
      promoteWaitlist(g.id, g.max_players);
    }
    return g;
  },
  async remove(id) {
    await sleep();
    db.games.splice(db.games.findIndex((g) => g.id === id), 1);
    db.participants = db.participants.filter((p) => p.game_id !== id);
  },
};

export const gameParticipantsService: typeof Real.gameParticipantsService = {
  async listByGame(gameId) {
    await sleep();
    return db.participants.filter((p) => p.game_id === gameId).map(withPlayer);
  },
  async listUnpaid() {
    await sleep();
    return db.participants
      .flatMap((p) => {
        const g = db.games.find((x) => x.id === p.game_id);
        if (!g || g.status === "cancelled" || !isUnpaidDebt(p)) return [];
        const venue = db.venues.find((v) => v.id === g.venue_id);
        const game = { id: g.id, game_date: g.game_date, status: g.status, venue: venue ? { name: venue.name } : null };
        return [{ ...withPlayer(p), game }];
      })
      .sort((a, b) => b.game.game_date.localeCompare(a.game.game_date));
  },
  async add(payload) {
    await sleep();
    const p = makeParticipant(payload.game_id, payload.player_id, payload.status ?? "invited");
    Object.assign(p, payload);
    db.participants.push(p);
    return p;
  },
  async addMany(gameId, playerIds, status = "invited", ids) {
    await sleep();
    playerIds.forEach((pid, i) => {
      const row = makeParticipant(gameId, pid, status);
      if (ids?.[i]) row.id = ids[i];
      db.participants.push(row);
    });
  },
  async update(id, payload) {
    await sleep();
    const p = db.participants.find((x) => x.id === id)!;
    Object.assign(p, payload, { updated_at: NOW() });
    return p;
  },
  async remove(id) {
    await sleep();
    const gone = db.participants.find((p) => p.id === id);
    db.participants = db.participants.filter((p) => p.id !== id);
    if (gone) {
      const teamsOfGame = new Set(db.teams.filter((t) => t.game_id === gone.game_id).map((t) => t.id));
      db.teamMembers = db.teamMembers.filter(
        (m) => !(m.player_id === gone.player_id && teamsOfGame.has(m.team_id)),
      );
    }
  },
};

function promoteWaitlist(gameId: string, max: number | null) {
  const rows = db.participants.filter((p) => p.game_id === gameId);
  let free = max == null ? Infinity : max - rows.filter((p) => isGoing(p.status)).length;
  const reserve = rows
    .filter((p) => p.status === "waitlist")
    .sort((a, b) => (a.waitlisted_at ?? a.created_at).localeCompare(b.waitlisted_at ?? b.created_at));
  for (const p of reserve) {
    if (free <= 0) break;
    Object.assign(p, { status: "confirmed", is_billable: true, waitlisted_at: null, updated_at: NOW() });
    free -= 1;
  }
}

function makeParticipant(
  game_id: string,
  player_id: string,
  status: GameParticipant["status"],
): GameParticipant {
  return {
    id: uid("gp"),
    game_id,
    player_id,
    status,
    has_paid: false,
    paid_amount: null,
    payment_method: null,
    is_billable: defaultBillableForStatus(status),
    played_minutes: null,
    attendance_note: null,
    payment_note: null,
    waitlisted_at: null,
    created_at: NOW(),
    updated_at: NOW(),
  };
}

export const teamsService: typeof Real.teamsService = {
  async listByGame(gameId) {
    await sleep();
    return db.teams.filter((t) => t.game_id === gameId);
  },
  async create(payload) {
    await sleep();
    const t: GameTeam = {
      id: uid("team"),
      color: "blue",
      sort_order: 0,
      created_at: NOW(),
      updated_at: NOW(),
      ...payload,
    } as GameTeam;
    db.teams.push(t);
    return t;
  },
  async update(id, payload) {
    await sleep();
    const t = db.teams.find((x) => x.id === id)!;
    Object.assign(t, payload);
    return t;
  },
  async createMany(gameId, teams) {
    await sleep();
    return teams.map((t) => {
      const team: GameTeam = {
        id: uid("team"),
        game_id: gameId,
        name: t.name,
        color: t.color,
        sort_order: t.sort_order,
        created_at: NOW(),
        updated_at: NOW(),
      };
      db.teams.push(team);
      for (const player_id of t.member_ids) db.teamMembers.push({ team_id: team.id, player_id, created_at: NOW() });
      return team;
    });
  },
  async addMember(teamId, playerId) {
    await sleep(50);
    if (!db.teamMembers.some((m) => m.team_id === teamId && m.player_id === playerId)) {
      db.teamMembers.push({ team_id: teamId, player_id: playerId, created_at: NOW() });
    }
  },
  async removeMember(teamId, playerId) {
    await sleep(50);
    db.teamMembers = db.teamMembers.filter((m) => !(m.team_id === teamId && m.player_id === playerId));
  },
  async remove(id) {
    await sleep();
    // Like the real FK: a team that played a round can't go.
    if (mockRounds.some((r) => r.team_a_id === id || r.team_b_id === id)) {
      throw new Error('update or delete on table "game_teams" violates foreign key constraint');
    }
    db.teams = db.teams.filter((t) => t.id !== id);
    db.teamMembers = db.teamMembers.filter((m) => m.team_id !== id);
  },
};
