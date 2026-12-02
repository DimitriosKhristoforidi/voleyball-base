import { Rating } from "@/components/ui";
import { PLAYER_SKILL_MAX } from "@/types/domain";

interface SkillRatingProps {
  label: string;
  /** Current rating (0-5) or null when not rated. */
  value: number | null;
  onChange: (value: number | null) => void;
}

/** One skill: label + 0..5 rating. Tapping the active value clears it. */
export function SkillRating({ label, value, onChange }: SkillRatingProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="min-w-0 flex-1 truncate text-sm">{label}</span>
      <Rating label={label} value={value} onChange={onChange} max={PLAYER_SKILL_MAX} allowZero />
    </div>
  );
}
