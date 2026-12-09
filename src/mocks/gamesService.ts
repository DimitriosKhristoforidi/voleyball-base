import type * as Real from "../services/gamesService";
import { todayISO } from "@/lib/date";
import { defaultBillableForStatus, isGoing } from "@/lib/payments";
import type {
  Game,
  GameDetail,
  GameParticipant,
  GameTeam,
  GameWithVenue,
  ParticipantWithPlayer,
  PublicGameView,
} from "@/types/domain";
import { db, sleep, uid } from "./data";

export type GamesListFilter = Real.GamesListFilter;

const NOW = () => new Date().toISOString();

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
  const today = todayISO();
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
      .sort((a, b) => a.sort_order - b.sort_order),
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
    const today = todayISO();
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
    Object.assign(g, payload, { updated_at: NOW() });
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
  async listUnpaidUpcoming() {
    await sleep();
    const today = todayISO();
    return db.participants
      .filter((p) => {
        const g = db.games.find((x) => x.id === p.game_id);
        return (
          !p.has_paid &&
          (p.status === "confirmed" || p.status === "attended") &&
          !!g &&
          g.game_date >= today
        );
      })
      .map(withPlayer);
  },
  async add(payload) {
    await sleep();
    const p = makeParticipant(payload.game_id, payload.player_id, payload.status ?? "invited");
    Object.assign(p, payload);
    db.participants.push(p);
    return p;
  },
  async addMany(gameId, playerIds, status = "invited") {
    await sleep();
    for (const pid of playerIds) db.participants.push(makeParticipant(gameId, pid, status));
  },
  async update(id, payload) {
    await sleep();
    const p = db.participants.find((x) => x.id === id)!;
    Object.assign(p, payload, { updated_at: NOW() });
    return p;
  },
  async remove(id) {
    await sleep();
    db.participants = db.participants.filter((p) => p.id !== id);
  },
  async assignTeam(participantId, teamId) {
    await sleep(50);
    const p = db.participants.find((x) => x.id === participantId);
    if (p) p.team_id = teamId;
  },
  async assignTeamMany(assignments) {
    for (const a of assignments) await gameParticipantsService.assignTeam(a.participantId, a.teamId);
  },
};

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
    team_id: null,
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
  async remove(id) {
    await sleep();
    db.teams = db.teams.filter((t) => t.id !== id);
    for (const p of db.participants) if (p.team_id === id) p.team_id = null;
  },
};
