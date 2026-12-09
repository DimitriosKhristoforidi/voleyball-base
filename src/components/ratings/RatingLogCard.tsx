import { Card } from "@/components/ui";
import { PLAYER_ALL_SKILL_FIELDS, type PlayerSkillField, type RatingLogSubmission } from "@/types/domain";

/** Short skill labels for the log grid, in rating-page order. */
export const SKILL_SHORT_RU: Record<PlayerSkillField, string> = {
  skill_power: "Сила",
  skill_speed: "Скор",
  skill_jumping: "Прыж",
  skill_technique: "Техн",
  skill_stamina: "Вын",
  skill_intelligence: "Инт",
  skill_serve: "Пода",
  skill_block: "Блок",
  skill_set: "Связ",
  skill_attack: "Атак",
  skill_reception: "Приём",
};

function playersWord(n: number): string {
  return n % 10 === 1 && n % 100 !== 11 ? "игрока" : "игроков";
}

function formatSentAt(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    timeZone: "Asia/Bishkek",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** One rater's submission: every rated player with all 11 scores. */
export function RatingLogCard({ submission }: { submission: RatingLogSubmission }) {
  const n = submission.entries.length;
  return (
    <Card className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 truncate text-[17px] font-semibold">{submission.rater_name}</h2>
        <span className="shrink-0 text-[13px] text-muted">{formatSentAt(submission.created_at)}</span>
      </div>
      <p className="text-[13px] text-muted">
        {n === 0 ? "никого не оценил" : `оценил ${n} ${playersWord(n)}`}
      </p>

      {n > 0 && (
        <ul className="mt-3 flex flex-col gap-3">
          {submission.entries.map((e) => (
            <li key={e.ratee_id} className="rounded-2xl bg-background p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{e.ratee_name}</span>
                <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[13px] font-semibold tabular-nums text-accent-foreground">
                  {e.avg.toFixed(1)}
                </span>
              </div>
              <dl className="mt-2 grid grid-cols-6 gap-x-1 gap-y-2">
                {PLAYER_ALL_SKILL_FIELDS.map((f) => (
                  <div key={f} className="flex min-w-0 flex-col items-center">
                    <dt className="text-[10px] leading-tight text-muted">{SKILL_SHORT_RU[f]}</dt>
                    <dd className="text-[15px] font-semibold tabular-nums">{e[f]}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
