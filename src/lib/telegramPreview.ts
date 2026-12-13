import { formatDateHeadingRu, formatDateRu, formatDateShortRu, formatTimeRange } from "@/lib/date";
import {
  calculateParticipantPayments,
  effectivePlayedMinutes,
  getGameDurationMinutes,
  isGoing,
  isParticipantBillable,
} from "@/lib/payments";
import { getPublicGameUrl, getRateGameUrl, getStatsUrl } from "@/lib/publicGameUrl";
import { canPlay } from "@/lib/teams";
import type { GameDetail, ParticipantWithPlayer } from "@/types/domain";

const TEAM_COLOR_EMOJI: Record<string, string> = {
  blue: "🔵",
  red: "🔴",
  emerald: "🟢",
  green: "🟢",
  amber: "🟡",
  yellow: "🟡",
  violet: "🟣",
  purple: "🟣",
  rose: "🌹",
  cyan: "🔷",
  orange: "🟠",
};

function currencyLabel(code: string | null | undefined): string {
  switch ((code ?? "").trim().toUpperCase()) {
    case "KGS":
      return "сом";
    case "RUB":
      return "руб";
    case "KZT":
      return "тг";
    case "USD":
      return "$";
    case "EUR":
      return "€";
    default:
      return (code ?? "").trim().toUpperCase() || "сом";
  }
}

function displayName(fullName: string, telegram: string | null): string {
  const name = fullName.trim();
  const tg = telegram?.trim();
  if (!tg) return name;
  const handle = tg.startsWith("@") ? tg : `@${tg}`;
  return `${name} (${handle})`;
}

function perPersonLine(game: GameDetail): string | null {
  const totalCost = game.total_cost;
  if (totalCost == null || totalCost <= 0) return null;
  const duration = getGameDurationMinutes(game);
  const billable = game.participants.filter(isParticipantBillable);
  if (billable.length === 0) return null;
  const totalMinutes = billable.reduce(
    (acc, p) => acc + effectivePlayedMinutes(p, duration),
    0,
  );
  const share =
    totalMinutes <= 0
      ? Math.ceil(totalCost / billable.length)
      : Math.ceil(
          Math.max(
            ...billable.map(
              (p) =>
                (totalCost * effectivePlayedMinutes(p, duration)) / totalMinutes,
            ),
          ),
        );
  return `Оплата по ${share} ${currencyLabel(game.venue?.currency)}`;
}

function reserveOf(game: GameDetail) {
  return game.participants
    .filter((p) => p.status === "waitlist")
    .sort((a, b) =>
      (a.waitlisted_at ?? a.created_at).localeCompare(b.waitlisted_at ?? b.created_at),
    );
}

/** Telegram's limit for a photo caption. Same as CAPTION_LIMIT in supabase/functions/_shared/telegram-send.ts. */
export const CAPTION_LIMIT = 1024;

/**
 * Text the group will see for a manual reminder. Mirrors the edge function
 * (reminderContent in supabase/functions/_shared/pinned-reminder.ts, which
 * can't be imported here: it is Deno code). «С QR» goes as a photo caption, so
 * when the full list outgrows 1024 characters the counts-only form is used.
 */
export function buildReminderPreview(
  game: GameDetail,
  withPayment: boolean,
): string {
  const text = reminderText(game, withPayment, false);
  if (withPayment && text.length > CAPTION_LIMIT) {
    return reminderText(game, withPayment, true).slice(0, CAPTION_LIMIT);
  }
  return text;
}

/** Same as buildReminderMessage in supabase/functions/_shared/telegram-message.ts. */
function reminderText(game: GameDetail, withPayment: boolean, compact: boolean): string {
  const lines: string[] = [];
  const title = game.title?.trim();
  if (title) {
    lines.push(title, "");
  }
  lines.push(`📅 ${formatDateRu(game.game_date)}`);
  const time = formatTimeRange(game.start_time, game.end_time);
  lines.push(`🕘 ${time || "время уточним"}`);
  if (game.venue?.name) {
    const addr = game.venue.address ? `, ${game.venue.address}` : "";
    lines.push(`📍 ${game.venue.name}${addr}`);
  } else {
    lines.push("📍 место уточним");
  }
  if (game.venue?.map_url) lines.push(`🗺 ${game.venue.map_url}`);
  if (withPayment) {
    const pay = perPersonLine(game);
    if (pay) lines.push("", pay);
  }
  // The bot adds the 🔗 line only when PUBLIC_APP_URL is set; the preview runs
  // in the app itself, so the link is always known here.
  lines.push("", `🔗 ${getPublicGameUrl(game.id)}`);
  const going = game.participants.filter((p) => isGoing(p.status));
  const reserve = reserveOf(game);
  if (compact) {
    const limit = game.max_players != null ? ` из ${game.max_players}` : "";
    lines.push("", `Идут: ${going.length}${limit}`);
    if (reserve.length > 0) lines.push(`Резерв: ${reserve.length}`);
    lines.push("Список — по ссылке 🔗");
    if (game.status === "cancelled") lines.push("", "⚠️ Игра отменена");
    if (game.notes) lines.push("", game.notes);
    return lines.join("\n");
  }
  lines.push("", `Участники (${going.length}):`);
  if (going.length === 0) {
    lines.push("— пока никого нет");
  } else {
    going.forEach((p, i) => {
      lines.push(
        `${i + 1}. ${displayName(p.player.full_name, p.player.telegram_username)}`,
      );
    });
  }
  if (game.max_players != null) {
    lines.push("", `Лимит: ${going.length}/${game.max_players}`);
  }
  if (reserve.length > 0) {
    lines.push("", `Резерв (${reserve.length}):`);
    reserve.forEach((p, i) => {
      lines.push(
        `${i + 1}. ${displayName(p.player.full_name, p.player.telegram_username)}`,
      );
    });
  }
  if (game.status === "cancelled") lines.push("", "⚠️ Игра отменена");
  if (game.notes) lines.push("", game.notes);
  return lines.join("\n");
}

/**
 * Text the group will see for the chosen teams (all teams when left out or
 * empty — same as buildTeamsMessage in the edge function).
 * Only players marked «пришёл»; a player in two chosen teams is in both;
 * «Без команды» lists those in none of them.
 */
export function buildTeamsPreview(game: GameDetail, teamIds?: string[]): string {
  const lines: string[] = [];
  const title = game.title?.trim();
  if (title) lines.push(title, "");
  lines.push("🏐 Составы команд");
  const playing = game.participants.filter((p) => canPlay(p.status));
  const byPlayer = new Map(playing.map((p) => [p.player_id, p]));
  const name = (p: ParticipantWithPlayer) => displayName(p.player.full_name, p.player.telegram_username);

  const chosen = teamIds && teamIds.length > 0 ? new Set(teamIds) : null;
  const teams = game.teams
    .filter((t) => !chosen || chosen.has(t.id))
    .sort((a, b) => a.sort_order - b.sort_order);
  const inTeam = new Set<string>();
  for (const team of teams) {
    const members = team.members
      .map((id) => byPlayer.get(id))
      .filter((p): p is ParticipantWithPlayer => p != null);
    members.forEach((m) => inTeam.add(m.player_id));
    const emoji = TEAM_COLOR_EMOJI[team.color] ?? "⚪️";
    lines.push("", `${emoji} ${team.name} — ${members.length}`);
    if (members.length === 0) lines.push("— пусто");
    else members.forEach((m, i) => lines.push(`${i + 1}. ${name(m)}`));
  }

  const bench = playing.filter((p) => !inTeam.has(p.player_id));
  if (bench.length > 0) {
    lines.push("", `⚪️ Без команды — ${bench.length}`);
    bench.forEach((m, i) => lines.push(`${i + 1}. ${name(m)}`));
  }

  // As in the reminder: the bot prints the link only when PUBLIC_APP_URL is set.
  lines.push("", `🔗 ${getPublicGameUrl(game.id)}`);
  return lines.join("\n");
}

/** Last day the rating link works (game day + 2). Same as the edge function. */
function ratingDeadline(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const end = new Date(Date.UTC(y, m - 1, d + 2));
  return formatDateShortRu(end.toISOString().slice(0, 10));
}

/** Post-game rating invite. Same copy as buildRatingMessage in the edge function. */
export function buildRatingPreview(game: Pick<GameDetail, "id" | "game_date" | "title">): string {
  const lines: string[] = [];
  const title = game.title?.trim();
  if (title) lines.push(title, "");
  lines.push(
    `🏐 Оценим игру ${formatDateHeadingRu(game.game_date)}!`,
    "Выбери себя и поставь оценки ребятам — займёт пару минут.",
    `Ссылка работает до конца ${ratingDeadline(game.game_date)}.`,
    "",
    `👉 ${getRateGameUrl(game.id)}`,
    `📊 Статистика: ${getStatsUrl()}`,
  );
  return lines.join("\n");
}

/** One unpaid participant; amount is what the bot will print (rounded up). */
export interface DebtItem {
  participant_id: string;
  amount: number;
  full_name: string;
  telegram_username: string | null;
  game_date: string;
  currency: string;
}

/** Billable, unpaid participants of a game with what is still owed. */
export function debtItems(game: GameDetail): DebtItem[] {
  if (game.status === "cancelled") return [];
  const byId = new Map(game.participants.map((p) => [p.id, p]));
  return calculateParticipantPayments(game)
    .participants.filter(
      (r) => r.is_billable && !r.has_paid && r.remaining_amount > 0,
    )
    .map((r) => {
      const p = byId.get(r.participant_id)!;
      return {
        participant_id: r.participant_id,
        amount: r.remaining_amount,
        full_name: p.player.full_name,
        telegram_username: p.player.telegram_username,
        game_date: game.game_date,
        currency: game.venue?.currency ?? "KGS",
      };
    });
}

const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

function mention(fullName: string, telegram: string | null): string {
  const tg = telegram?.trim().replace(/^@/, "");
  return tg ? `@${tg}` : fullName.trim();
}

/** Debts reminder. Same copy as buildDebtsMessage in the edge function. */
export function buildDebtsPreview(items: DebtItem[]): string {
  const sorted = [...items].sort(
    (a, b) =>
      b.game_date.localeCompare(a.game_date) ||
      a.full_name.localeCompare(b.full_name, "ru"),
  );
  return [
    "💸 Напоминание об оплате",
    "",
    ...sorted.map((d) => {
      const [, m, day] = d.game_date.split("-").map(Number);
      const amount = String(Math.ceil(d.amount)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
      return `${mention(d.full_name, d.telegram_username)} — ${amount} ${currencyLabel(d.currency)} (${day} ${MONTHS_SHORT[m - 1]})`;
    }),
  ].join("\n");
}

export interface GameFactsPreview {
  game_date: string;
  start_time: string | null;
  end_time: string | null;
  venue: string | null;
  cancelled: boolean;
}

/** Reply to the pinned reminder after date/time/place changed (or the game was cancelled). Same copy as buildChangeMessage. Null when nothing to tell. */
export function buildChangePreview(after: GameFactsPreview, before: GameFactsPreview): string | null {
  if (after.cancelled && !before.cancelled) {
    return `❌ Игра ${formatDateHeadingRu(after.game_date)} отменена`;
  }
  const lines: string[] = [];
  if (after.game_date !== before.game_date) {
    lines.push(`📅 ${formatDateHeadingRu(after.game_date)} (было: ${formatDateHeadingRu(before.game_date)})`);
  }
  const ta = formatTimeRange(after.start_time, after.end_time);
  const tb = formatTimeRange(before.start_time, before.end_time);
  if (ta !== tb) lines.push(`🕘 ${ta || "время уточним"} (было: ${tb || "время уточним"})`);
  if ((after.venue ?? "") !== (before.venue ?? "")) {
    lines.push(`📍 ${after.venue || "место уточним"} (было: ${before.venue || "место уточним"})`);
  }
  if (lines.length === 0) return null;
  return [`📌 Изменения в игре ${formatDateHeadingRu(after.game_date)}:`, ...lines].join("\n");
}
