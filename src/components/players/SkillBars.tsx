import { cn } from "@/lib/utils";
import {
  PLAYER_SKILL_LABEL_ALL,
  PLAYER_SKILL_MAX,
  type PlayerSkillField,
  type SkillValues,
} from "@/types/domain";
import { formatDecimal } from "@/lib/number";

/** Bars per skill with an optional group-average tick. */
export function SkillBars({
  fields,
  values,
  average,
}: {
  fields: readonly PlayerSkillField[];
  values: SkillValues;
  average?: SkillValues;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      {fields.map((f) => {
        const v = values[f];
        const avg = average?.[f];
        return (
          <div key={f} className="flex items-center gap-3">
            <span className="w-28 shrink-0 text-sm text-muted">{PLAYER_SKILL_LABEL_ALL[f]}</span>
            <div className="relative h-2 flex-1 rounded-full bg-background">
              <div
                className={cn("h-full rounded-full bg-accent transition-[width] duration-500", v == null && "bg-transparent")}
                style={{ width: `${((v ?? 0) / PLAYER_SKILL_MAX) * 100}%` }}
              />
              {avg != null && (
                <span
                  aria-hidden
                  title="Среднее по группе"
                  className="absolute -top-1 h-4 w-0.5 rounded-full bg-muted"
                  style={{ left: `calc(${(avg / PLAYER_SKILL_MAX) * 100}% - 1px)` }}
                />
              )}
            </div>
            <span className="w-8 shrink-0 text-right text-sm font-medium tabular-nums">{v != null ? formatDecimal(v) : "—"}</span>
          </div>
        );
      })}
    </div>
  );
}
