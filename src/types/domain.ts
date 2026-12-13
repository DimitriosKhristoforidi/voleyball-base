import type { Database } from "./database";

type Tables = Database["public"]["Tables"];

export type Player = Tables["players"]["Row"];
export type PlayerInsert = Tables["players"]["Insert"];
export type PlayerUpdate = Tables["players"]["Update"];

export type Venue = Tables["venues"]["Row"];
export type VenueInsert = Tables["venues"]["Insert"];
export type VenueUpdate = Tables["venues"]["Update"];

export type Game = Tables["games"]["Row"];
export type GameInsert = Tables["games"]["Insert"];
export type GameUpdate = Tables["games"]["Update"];

export type GameParticipant = Tables["game_participants"]["Row"];
export type GameParticipantInsert = Tables["game_participants"]["Insert"];
export type GameParticipantUpdate = Tables["game_participants"]["Update"];

export type GameTeam = Tables["game_teams"]["Row"];
export type GameTeamInsert = Tables["game_teams"]["Insert"];
export type GameTeamUpdate = Tables["game_teams"]["Update"];

export type GameStatus = Database["public"]["Enums"]["game_status"];
export type ParticipantStatus =
  Database["public"]["Enums"]["participant_status"];
export type PaymentMethod = Database["public"]["Enums"]["payment_method"];
export type CostSource = Database["public"]["Enums"]["cost_source"];

// Joined / composite shapes
export type GameWithVenue = Game & {
  venue: Venue | null;
};

export type ParticipantWithPlayer = GameParticipant & {
  player: Player;
};

/** An unpaid participant with the game it is owed for (home screen). */
export type UnpaidParticipant = ParticipantWithPlayer & {
  game: { id: string; game_date: string; status: string; venue: { name: string } | null };
};

export type GameDetail = GameWithVenue & {
  participants: ParticipantWithPlayer[];
  teams: GameTeamWithMembers[];
};

/**
 * A team of a game: a lineup variant. `members` are player ids in the order
 * they were added; a player may be in several teams of the same game.
 */
export type GameTeamWithMembers = GameTeam & {
  members: string[];
};

/** Sanitized game payload returned by `get_public_game` RPC (all participants, no payment fields). */
export interface PublicGameVenue {
  name: string;
  address: string | null;
  map_url: string | null;
}

export interface PublicGamePlayer {
  full_name: string;
  telegram_username: string | null;
}

export interface PublicGameView {
  id: string;
  title: string | null;
  game_date: string;
  start_time: string | null;
  end_time: string | null;
  status: GameStatus;
  max_players: number | null;
  venue: PublicGameVenue | null;
  players: PublicGamePlayer[];
  /** Waitlist in queue order. */
  reserve: PublicGamePlayer[];
  /** Teams of the evening; only players marked «пришёл». */
  teams: { id: string; name: string; color: string; players: { full_name: string }[] }[];
  /** Rounds by start time; a playing one carries the live score. */
  rounds: {
    id: string;
    team_a_id: string;
    team_b_id: string;
    score_a: number | null;
    score_b: number | null;
    status: "playing" | "finished";
    started_at: string;
  }[];
  /** The rating window is open (game day … two days after). */
  rating_open: boolean;
}

/** A game on the public «Игры» tab (RPC get_public_games). */
export interface PublicGameCard {
  id: string;
  title: string | null;
  game_date: string;
  start_time: string | null;
  end_time: string | null;
  status: GameStatus;
  venue_name: string | null;
  /** Going players: everyone but cancelled, absent and waitlist. */
  going: number;
  max_players: number | null;
  /** The round being played now, with its live score. */
  playing: { team_a: string; team_b: string; score_a: number | null; score_b: number | null } | null;
}

export interface PublicGamesList {
  /** From today (Bishkek), soonest first. */
  upcoming: PublicGameCard[];
  /** The last 20, newest first. */
  past: PublicGameCard[];
}

// ---------- Constant arrays for select inputs / labels ----------

export const GAME_STATUSES: readonly GameStatus[] = [
  "planned",
  "completed",
  "cancelled",
] as const;

export const PARTICIPANT_STATUSES: readonly ParticipantStatus[] = [
  "invited",
  "confirmed",
  "attended",
  "absent",
  "cancelled",
  "waitlist",
] as const;

export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  "cash",
  "bank_transfer",
  "other",
] as const;

export const GAME_STATUS_LABEL_RU: Record<GameStatus, string> = {
  planned: "Запланирована",
  completed: "Завершена",
  cancelled: "Отменена",
};

export const PARTICIPANT_STATUS_LABEL_RU: Record<ParticipantStatus, string> = {
  invited: "Приглашён",
  confirmed: "Подтвердил",
  attended: "Пришёл",
  absent: "Не пришёл",
  cancelled: "Отказался",
  waitlist: "В резерве",
};

export const PAYMENT_METHOD_LABEL_RU: Record<PaymentMethod, string> = {
  cash: "Наличные",
  bank_transfer: "Перевод",
  other: "Другое",
};

// ---------- Player positions ----------
//
// Stored as TEXT[] in Postgres for flexibility. The UI restricts input to the
// list below; the type only widens to string[] at the DB boundary.

export const PLAYER_POSITIONS = [
  "setter",
  "outside_hitter",
  "opposite",
  "middle_blocker",
  "libero",
  "universal",
] as const;

export type PlayerPosition = (typeof PLAYER_POSITIONS)[number];

export const PLAYER_POSITION_LABEL_RU: Record<PlayerPosition, string> = {
  setter: "Связующий",
  outside_hitter: "Доигровщик",
  opposite: "Диагональный",
  middle_blocker: "Центральный",
  libero: "Либеро",
  universal: "Универсал",
};

export function isPlayerPosition(value: string): value is PlayerPosition {
  return (PLAYER_POSITIONS as readonly string[]).includes(value);
}

// ---------- Player skills ----------
//
// Skills come only from peer ratings on a 1..10 scale (player_ratings.skill_*).
// A player's effective skill is null until they have >= 3 ratings in 90 days.

// General physical / mental skills (hexagon).
export const PLAYER_SKILL_FIELDS = [
  "skill_power",
  "skill_speed",
  "skill_jumping",
  "skill_technique",
  "skill_stamina",
  "skill_intelligence",
] as const;

// Volleyball-specific technique skills (pentagon).
export const PLAYER_VOLLEY_SKILL_FIELDS = [
  "skill_serve",
  "skill_block",
  "skill_set",
  "skill_attack",
  "skill_reception",
] as const;

/** Every skill column, both groups combined. */
export const PLAYER_ALL_SKILL_FIELDS = [
  ...PLAYER_SKILL_FIELDS,
  ...PLAYER_VOLLEY_SKILL_FIELDS,
] as const;

export type PlayerSkillField =
  | (typeof PLAYER_SKILL_FIELDS)[number]
  | (typeof PLAYER_VOLLEY_SKILL_FIELDS)[number];

export const PLAYER_SKILL_MAX = 10;
/** Rating-card value for a player with no effective skill yet. */
export const PLAYER_RATING_DEFAULT = 5;

export const PLAYER_SKILL_LABEL_RU: Record<
  (typeof PLAYER_SKILL_FIELDS)[number],
  string
> = {
  skill_power: "Сила",
  skill_speed: "Скорость",
  skill_jumping: "Прыжок",
  skill_technique: "Техника",
  skill_stamina: "Выносливость",
  skill_intelligence: "Интеллект",
};

export const PLAYER_VOLLEY_SKILL_LABEL_RU: Record<
  (typeof PLAYER_VOLLEY_SKILL_FIELDS)[number],
  string
> = {
  skill_serve: "Подача",
  skill_block: "Блок",
  skill_set: "Связка",
  skill_attack: "Атака",
  skill_reception: "Прием",
};

/** Labels for every skill, both groups. */
export const PLAYER_SKILL_LABEL_ALL: Record<PlayerSkillField, string> = {
  ...PLAYER_SKILL_LABEL_RU,
  ...PLAYER_VOLLEY_SKILL_LABEL_RU,
};

/**
 * Axis order for the general-skills hexagon: the longest labels
 * (Выносливость / Интеллект) go top & bottom where they are center-anchored.
 */
export const PLAYER_SKILL_RADAR_ORDER = [
  "skill_stamina",
  "skill_power",
  "skill_jumping",
  "skill_intelligence",
  "skill_technique",
  "skill_speed",
] as const satisfies readonly PlayerSkillField[];

type PlayerSkills = Partial<Record<PlayerSkillField, number | null>>;

/** True if the player has at least one skill (any group) rated. */
export function playerHasSkills(player: PlayerSkills): boolean {
  return PLAYER_ALL_SKILL_FIELDS.some((f) => player[f] != null);
}

/** Sum of all rated skills across both groups (unrated count as 0). */
export function playerSkillTotal(player: PlayerSkills): number {
  return PLAYER_ALL_SKILL_FIELDS.reduce((acc, f) => acc + (player[f] ?? 0), 0);
}

/** Average of the rated skills across both groups (1..10), or null. */
export function playerSkillAverage(player: PlayerSkills): number | null {
  const rated = PLAYER_ALL_SKILL_FIELDS.map((f) => player[f]).filter(
    (v): v is number => v != null,
  );
  if (rated.length === 0) return null;
  return rated.reduce((a, b) => a + b, 0) / rated.length;
}

// ---------- Teams ----------
//
// Color is stored as a token string; the UI maps it to concrete classes.

export const TEAM_COLORS = [
  "blue",
  "red",
  "emerald",
  "amber",
  "violet",
  "rose",
  "cyan",
  "orange",
] as const;

export type TeamColor = (typeof TEAM_COLORS)[number];

/** Cyrillic letters used to auto-name teams: Команда А, Команда Б, ... */
const TEAM_NAME_LETTERS = [
  "А",
  "Б",
  "В",
  "Г",
  "Д",
  "Е",
  "Ж",
  "З",
  "И",
  "К",
] as const;

/** Suggest a team name for the Nth (0-based) team in a game. */
export function nextTeamName(index: number): string {
  const letter = TEAM_NAME_LETTERS[index] ?? String(index + 1);
  return `Команда ${letter}`;
}

/** Suggest a team color for the Nth (0-based) team, cycling the palette. */
export function nextTeamColor(index: number): TeamColor {
  return TEAM_COLORS[index % TEAM_COLORS.length];
}

// ---------- Derived payment status (computed, not stored) ----------

export type PaymentStatus =
  | "unpaid"
  | "partially_paid"
  | "paid"
  | "overpaid"
  | "not_billable";

export const PAYMENT_STATUS_LABEL_RU: Record<PaymentStatus, string> = {
  unpaid: "Не оплачено",
  partially_paid: "Частично",
  paid: "Оплачено",
  overpaid: "Переплата",
  not_billable: "Без оплаты",
};

// ---------- Peer ratings & public stats ----------

/** Skill value per field; null = not rated. */
export type SkillValues = Record<PlayerSkillField, number | null>;
/** A full 1..10 score per field (a submitted rating). */
export type SkillScores = Record<PlayerSkillField, number>;

export type SkillSource = "peers" | "none";
export type RatingWindow = "open" | "not_yet" | "closed" | "cancelled";

export interface EffectiveSkillsRow {
  player_id: string;
  skills: SkillValues;
  peer_count: number;
  source: SkillSource;
}

export interface RatingSessionPlayer {
  id: string;
  full_name: string;
  already_rated: boolean;
  /** False until the player has >= 3 ratings in 90 days. */
  has_skills: boolean;
  /** Prefill for the rating card (rounded effective skill 1..10, or 5). */
  skills: SkillScores;
}

export interface RatingSession {
  game: {
    id: string;
    game_date: string;
    start_time: string | null;
    end_time: string | null;
    status: GameStatus;
    venue_name: string | null;
  };
  window: RatingWindow;
  players: RatingSessionPlayer[];
}

export type RatingInput = { ratee_id: string } & SkillScores;

export interface PublicPlayerStats {
  id: string;
  full_name: string;
  positions: string[];
  skills: SkillValues;
  rating: number | null;
  peer_count: number;
  source: SkillSource;
  attended_90: number;
  games_90: number;
  games_total: number;
}

export interface PublicStats {
  players: PublicPlayerStats[];
  group_avg: SkillValues;
}

/** Average rating from teammates for one calendar month (game date). */
export interface RatingHistoryPoint {
  month: string; // YYYY-MM
  rating: number;
  count: number;
}

// ---------- Rounds: a match between two teams of a game ----------

export type GameRound = {
  id: string;
  game_id: string;
  team_a_id: string;
  team_b_id: string;
  score_a: number | null;
  score_b: number | null;
  status: "playing" | "finished";
  started_at: string;
  finished_at: string | null;
  /** Last change of the score: a fresher copy on the device wins over it. */
  updated_at: string;
  /** Lineup snapshot taken when the score is entered; empty while playing. */
  players: { player_id: string; team_id: string; full_name: string }[];
};

/** A player's finished rounds of the last 90 days. */
export type PlayerRounds = {
  played: number;
  won: number;
  /** Teammates with ≥ 5 rounds together, best win rate first, up to three. */
  partners: { player_id: string; full_name: string; played: number; won: number }[];
};

export type PublicPlayer = PublicPlayerStats & {
  /** Missing on an old server. */
  rounds?: PlayerRounds;
  recent: { game_date: string; attended: boolean }[];
  /** Last 12 months, oldest first; may be missing on an old server. */
  history?: RatingHistoryPoint[];
  group_avg: SkillValues;
};

// ---------- Rating log (who rated whom; owner + granted admins only) ----------

export interface RatingAccess {
  can_view: boolean;
  is_owner: boolean;
}

export interface RatingAccessRow extends RatingAccess {
  user_id: string;
  email: string;
}

export interface RatingLogGame {
  game_id: string;
  game_date: string;
  start_time: string | null;
  venue_name: string | null;
  /** How many players submitted ratings for this game. */
  raters: number;
}

export type RatingLogEntry = SkillScores & {
  ratee_id: string;
  ratee_name: string;
  /** Mean of the 11 scores, one decimal. */
  avg: number;
};

export interface RatingLogSubmission {
  id: string;
  rater_id: string;
  rater_name: string;
  created_at: string;
  entries: RatingLogEntry[];
}

/** Payment receipt sent to the bot (statuses as in `payment_receipts`). */
export type ReceiptStatus =
  | "new"
  | "auto_paid"
  | "awaiting_choice"
  | "paid_by_choice"
  | "needs_review"
  | "no_debt"
  | "resolved"
  | "dismissed";

export interface PaymentReceipt {
  id: string;
  created_at: string;
  status: ReceiptStatus;
  reason: string | null;
  player: { id: string; full_name: string } | null;
  telegram_user_id: number | null;
  /** null: the bot did not read the receipt (duplicate, unknown sender, OCR failed). */
  amounts_found: number[] | null;
  amount_paid: number | null;
  participant_ids: string[];
}

/** The evening behind a scoreboard link: teams (players marked «пришёл») and rounds. */
export type BoardView = {
  game: {
    id: string;
    title: string | null;
    game_date: string;
    start_time: string | null;
    end_time: string | null;
    status: string;
  };
  teams: {
    id: string;
    name: string;
    color: string;
    sort_order: number;
    players: { player_id: string; full_name: string }[];
  }[];
  rounds: Omit<GameRound, "players">[];
};

/** Who this device is: a player confirmed through the Telegram bot, and the device secret. */
export type DeviceMe = { playerId: string; secret: string };

export type IdentityStart =
  | { result: "ok"; challenge: string; secret: string }
  | { result: "not_found" | "no_telegram" | "too_many" };

export type IdentityStatus = {
  status: "pending" | "confirmed" | "declined" | "expired";
  player_id?: string;
  reject_reason?: "not_yours" | "linked_to_other";
  other_player_name?: string;
};
