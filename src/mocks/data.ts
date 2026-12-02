/**
 * In-memory demo data for `vite --mode mock`. Never bundled in production:
 * only reachable through the mock-mode aliases in vite.config.ts.
 */
import { defaultBillableForStatus } from "@/lib/payments";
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

export function sleep(ms = 150): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function isoDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function player(
  id: string,
  full_name: string,
  positions: string[],
  skill: number,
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
    skill_attack: skill,
    skill_block: skill - 1,
    skill_intelligence: skill,
    skill_jumping: skill,
    skill_power: skill + 1,
    skill_reception: skill,
    skill_serve: skill,
    skill_set: skill - 1,
    skill_speed: skill,
    skill_stamina: skill,
    skill_technique: skill,
    created_at: NOW,
    updated_at: NOW,
  };
}

const players: Player[] = [
  player("p1", "Алексей Ким", ["setter"], 4),
  player("p2", "Марина Ли", ["outside_hitter"], 4),
  player("p3", "Данияр Асанов", ["middle_blocker"], 3),
  player("p4", "Ольга Петрова", ["libero"], 4),
  player("p5", "Тимур Исаев", ["opposite"], 5),
  player("p6", "Айгерим Садыкова", ["outside_hitter"], 3),
  player("p7", "Сергей Волков", ["universal"], 3),
  player("p8", "Нурлан Беков", ["middle_blocker"], 4),
  player("p9", "Катя Смирнова", ["setter", "libero"], 3),
  player("p10", "Эмиль Жумабаев", ["outside_hitter"], 2),
  player("p11", "Александра Константинопольская-Белоусова", ["universal"], 4),
  player("p12", "Руслан Токтогулов", ["opposite"], 4),
  player("p13", "Игорь Неактивный", ["universal"], 3, false),
  player("p14", "Вика Отпуск", ["libero"], 3, false),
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
  game("game-nocost", 10, { total_cost: null, end_time: null, cost_source: "manual" }),
  game("game-noend", 14, { end_time: null, total_cost: 3000, cost_source: "manual" }),
];

const teams: GameTeam[] = [
  { id: "t1", game_id: "game-today", name: "Синие", color: "blue", sort_order: 0, created_at: NOW, updated_at: NOW },
  { id: "t2", game_id: "game-today", name: "Белые", color: "amber", sort_order: 1, created_at: NOW, updated_at: NOW },
];

function part(
  game_id: string,
  player_id: string,
  status: ParticipantStatus,
  has_paid: boolean,
  team_id: string | null = null,
  method: PaymentMethod | null = has_paid ? "cash" : null,
): GameParticipant {
  return {
    id: uid("gp"),
    game_id,
    player_id,
    status,
    has_paid,
    paid_amount: has_paid ? 400 : null,
    payment_method: method,
    is_billable: defaultBillableForStatus(status),
    played_minutes: null,
    team_id,
    attendance_note: null,
    payment_note: null,
    created_at: NOW,
    updated_at: NOW,
  };
}

const participants: GameParticipant[] = [
  part("game-today", "p1", "attended", true, "t1"),
  part("game-today", "p2", "attended", true, "t1"),
  part("game-today", "p3", "attended", false, "t2"),
  part("game-today", "p4", "attended", true, "t2", "bank_transfer"),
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
];

export const db = { players, venues, games, teams, participants };
export type MockDb = typeof db;
