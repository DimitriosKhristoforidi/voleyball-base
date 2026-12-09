import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { ratingLogService } from "@/services/ratingLogService";
import type { RatingAccess } from "@/types/domain";

const NONE: RatingAccess = { can_view: false, is_owner: false };
let cache: { userId: string; value: RatingAccess } | null = null;

/** The signed-in admin's rating-log access; null while it loads. Cached per user. */
export function useRatingAccess(): RatingAccess | null {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [value, setValue] = useState<RatingAccess | null>(
    cache && cache.userId === userId ? cache.value : null,
  );

  useEffect(() => {
    if (!userId) {
      setValue(null);
      return;
    }
    if (cache?.userId === userId) {
      setValue(cache.value);
      return;
    }
    setValue(null);
    let alive = true;
    ratingLogService
      .getAccess()
      .then((v) => {
        cache = { userId, value: v };
        if (alive) setValue(v);
      })
      .catch(() => alive && setValue(NONE));
    return () => {
      alive = false;
    };
  }, [userId]);

  return value;
}
