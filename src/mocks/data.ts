/**
 * In-memory demo data for `vite --mode mock`. Never bundled in production:
 * only reachable through the mock-mode aliases in vite.config.ts.
 */
import { todayInBishkek } from "@/lib/date";
import { defaultBillableForStatus } from "@/lib/payments";
import {
  PLAYER_ALL_SKILL_FIELDS,
  type SkillScores,
} from "@/types/domain";
import type {
  Game,
  GameParticipant,
  GameTeam,
  ParticipantStatus,
  PaymentMethod,
  Player,
  Venue,
} from "@/types/domain";

const NOW = new Date().toISOString();

let counter = 0;
export function uid(prefix = "id"): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

/** `?slow` in the URL keeps mock requests pending forever (to look at skeletons). */
const SLOW = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("slow");

export function sleep(ms = 150): Promise<void> {
  return new Promise((r) => (SLOW ? undefined : setTimeout(r, ms)));
}

/** Bishkek «today» + offset, so mock games line up with todayInBishkek(). */
function isoDate(offsetDays: number): string {
  const [y, m, d] = todayInBishkek().split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return t.toISOString().slice(0, 10);
}

function player(
  id: string,
  full_name: string,
  positions: string[],
  is_active = true,
): Player {
  return {
    id,
    full_name,
    positions,
    is_active,
    notes: null,
    phone: null,
    telegram_username: full_name.split(" ")[0].toLowerCase(),
    telegram_url: null,
    telegram_user_id: null,
    pending_review: false,
    created_at: NOW,
    updated_at: NOW,
  };
}

const players: Player[] = [
  player("p1", "Алексей Ким", ["setter"]),
  player("p2", "Марина Ли", ["outside_hitter"]),
  player("p3", "Данияр Асанов", ["middle_blocker"]),
  player("p4", "Ольга Петрова", ["libero"]),
  player("p5", "Тимур Исаев", ["opposite"]),
  player("p6", "Айгерим Садыкова", ["outside_hitter"]),
  player("p7", "Сергей Волков", ["universal"]),
  player("p8", "Нурлан Беков", ["middle_blocker"]),
  player("p9", "Катя Смирнова", ["setter", "libero"]),
  player("p10", "Эмиль Жумабаев", ["outside_hitter"]),
  player("p11", "Александра Константинопольская-Белоусова", ["universal"]),
  { ...player("p12", "Руслан Токтогулов", ["opposite"]), telegram_username: null },
  // Added by the bot after «Иду»: waits for the admin to confirm or merge.
  { ...player("p13", "Sasha K", []), telegram_username: "sashak", telegram_user_id: 5550001, pending_review: true },
  player("p14", "Игорь Неактивный", ["universal"], false),
  player("p15", "Вика Отпуск", ["libero"], false),
];

const venues: Venue[] = [
  {
    id: "v1",
    name: "СК «Динамо»",
    address: "ул. Токтогула, 101",
    map_url: "https://maps.example.com/dynamo",
    hourly_price: 2400,
    currency: "KGS",
    notes: null,
    created_at: NOW,
    updated_at: NOW,
  },
  {
    id: "v2",
    name: "Школа №5, спортзал",
    address: null,
    map_url: null,
    hourly_price: 1500,
    currency: "KGS",
    notes: null,
    created_at: NOW,
    updated_at: NOW,
  },
];

function game(
  id: string,
  offsetDays: number,
  over: Partial<Game> = {},
): Game {
  return {
    id,
    title: null,
    game_date: isoDate(offsetDays),
    start_time: "20:00:00",
    end_time: "22:00:00",
    status: "planned",
    venue_id: "v1",
    total_cost: 4800,
    cost_source: "venue_auto",
    max_players: 14,
    notes: null,
    price_per_player: null,
    telegram_reminder_sent_at: null,
    rating_invite_sent_at: null,
    rating_nudge_sent_at: null,
    tg_message_id: null,
    tg_message_photo: false,
    tg_with_payment: false,
    tg_pinned: false,
    tg_dirty_at: null,
    created_at: NOW,
    updated_at: NOW,
    ...over,
  };
}

const games: Game[] = [
  game("game-today", 0, {
    telegram_reminder_sent_at: new Date(Date.now() - 864e5).toISOString(),
  }),
  game("game-next", 7, { title: "Тренировка", venue_id: "v2", total_cost: 3000, cost_source: "manual" }),
  game("game-past", -7, { status: "completed" }),
  game("game-cancelled", 3, { status: "cancelled" }),
  game("game-rated-closed", -5, { status: "completed" }),
  game("game-past-2", -14, { status: "completed", venue_id: "v2", total_cost: 3000 }),
  game("game-nocost", 10, { total_cost: null, start_time: null, end_time: null, venue_id: null, cost_source: "manual" }),
  // Older months: only for the growth chart (outside the 90-day skill window).
  game("game-old-1", -160, { status: "completed" }),
  game("game-old-2", -125, { status: "completed" }),
  game("game-old-3", -95, { status: "completed" }),
  game("game-noend", 14, { end_time: null, total_cost: 3000, cost_source: "manual", max_players: 3 }),
];

const teams: GameTeam[] = [
  { id: "t1", game_id: "game-today", name: "Синие", color: "blue", sort_order: 0, created_at: NOW, updated_at: NOW },
  { id: "t2", game_id: "game-today", name: "Жёлтые", color: "amber", sort_order: 1, created_at: NOW, updated_at: NOW },
];

let waitSeq = 10;
/** Seed lineups: participant → team, turned into team members below. */
const seedLineups: { team_id: string; player_id: string }[] = [];
function part(
  game_id: string,
  player_id: string,
  status: ParticipantStatus,
  has_paid: boolean,
  team_id: string | null = null,
  method: PaymentMethod | null = has_paid ? "cash" : null,
): GameParticipant {
  if (team_id) seedLineups.push({ team_id, player_id });
  return {
    id: uid("gp"),
    game_id,
    player_id,
    status,
    has_paid,
    // «Оплатил» without a sum counts as the full share.
    paid_amount: null,
    payment_method: method,
    is_billable: defaultBillableForStatus(status),
    played_minutes: null,
    attendance_note: null,
    payment_note: null,
    waitlisted_at: status === "waitlist" ? new Date(Date.now() - waitSeq++ * 60_000).toISOString() : null,
    created_at: NOW,
    updated_at: NOW,
  };
}

const participants: GameParticipant[] = [
  part("game-today", "p1", "attended", true, "t1"),
  part("game-today", "p2", "attended", true, "t1"),
  part("game-today", "p3", "attended", false, "t2"),
  // Paid 400 before the share grew to 480: «доплатить 80».
  { ...part("game-today", "p4", "attended", true, "t2", "bank_transfer"), paid_amount: 400 },
  part("game-today", "p5", "attended", true, "t1"),
  part("game-today", "p6", "confirmed", false, "t2"),
  part("game-today", "p7", "absent", false),
  part("game-today", "p8", "attended", true, "t2"),
  part("game-today", "p9", "attended", true, "t1"),
  part("game-today", "p10", "cancelled", false),
  part("game-today", "p11", "attended", true, "t1"),
  part("game-today", "p12", "attended", true, "t2"),
  ...["p1", "p2", "p3", "p4", "p5", "p8"].map((p) => part("game-past", p, "attended", true)),
  ...["p1", "p2"].map((p) => part("game-cancelled", p, "confirmed", false)),
  ...["p3", "p5", "p9"].map((p) => part("game-nocost", p, "invited", false)),
  ...["p1", "p4", "p8"].map((p) => part("game-noend", p, "confirmed", false)),
  ...["p9", "p3"].map((p) => part("game-noend", p, "waitlist", false)),
  ...["p1", "p2", "p3", "p5", "p6", "p9"].map((p) => part("game-rated-closed", p, "attended", true)),
  ...["p1", "p2", "p5", "p7", "p8", "p12"].map((p) => part("game-past-2", p, "attended", true)),
];

export interface MockSubmission {
  id: string;
  game_id: string;
  rater_id: string;
  created_at: string;
}
export type MockRating = { submission_id: string; game_id: string; ratee_id: string } & SkillScores;

function scores(base: number, serve = base): SkillScores {
  const out = {} as SkillScores;
  for (const f of PLAYER_ALL_SKILL_FIELDS) out[f] = base;
  out.skill_serve = serve;
  return out;
}

const submissions: MockSubmission[] = [];
const ratings: MockRating[] = [];
function seedRating(game_id: string, rater_id: string, rated: [string, number, number?][]) {
  const id = uid("rs");
  submissions.push({ id, game_id, rater_id, created_at: new Date(Date.now() - (10 - submissions.length) * 3_600_000).toISOString() });
  for (const [ratee_id, base, serve] of rated) {
    ratings.push({ submission_id: id, game_id, ratee_id, ...scores(base, serve) });
  }
}
// Scale 1..10. Тимур (p5) and Марина (p2) get ≥ 3 ratings → peer skills;
// Алексей (p1) has 2 → still "мало оценок"; everyone else has none.
seedRating("game-past", "p1", [["p5", 9, 8], ["p2", 7]]);
seedRating("game-past", "p3", [["p5", 9], ["p2", 6], ["p1", 7]]);
seedRating("game-rated-closed", "p6", [["p5", 8], ["p2", 7, 9], ["p1", 6]]);
seedRating("game-past-2", "p8", [["p5", 10], ["p2", 8]]);
// Older months for the growth chart: a month shows only with ≥ 3 ratings.
for (const [g, base] of [["game-old-1", 6], ["game-old-2", 7], ["game-old-3", 8]] as const) {
  seedRating(g, "p1", [["p5", base, base - 1]]);
  seedRating(g, "p3", [["p5", base]]);
  seedRating(g, "p6", [["p5", base + 1]]);
}

export interface MockTeamMember {
  team_id: string;
  player_id: string;
  created_at: string;
}
// Lineups live in team members (a player may be in several teams).
const teamMembers: MockTeamMember[] = seedLineups.map((m) => ({ ...m, created_at: NOW }));

export const db = { players, venues, games, teams, teamMembers, participants, submissions, ratings };
export type MockDb = typeof db;
