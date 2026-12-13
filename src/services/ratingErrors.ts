export type RatingErrorCode =
  | "already_rated"
  | "rating_closed"
  | "not_attended"
  | "self_rating"
  | "invalid_rating"
  | "invalid_identity"
  | "update_required";

const CODES: RatingErrorCode[] = ["already_rated", "rating_closed", "not_attended", "self_rating", "invalid_rating",
  "invalid_identity",
  "update_required",
];

/** A rejected rating submission, with the server's reason code. */
export class RatingError extends Error {
  constructor(public readonly code: RatingErrorCode) {
    super(code);
    this.name = "RatingError";
  }
}

/** Maps a Supabase error message to a RatingError when it carries a known code. */
export function toRatingError(message: string | undefined): RatingError | null {
  const code = CODES.find((c) => message?.includes(c));
  return code ? new RatingError(code) : null;
}
