/**
 * /games/:id/rate — public post-game rating (no login).
 * Steps: who are you → confirm via Telegram (unless this device already is) →
 * one card per other player → summary → thanks.
 * The server identifies the rater by the device secret; one submission per (game, rater).
 */
import { RateWhoSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Ban, Check, CircleCheck, Hourglass, Lock, PartyPopper, Volleyball } from "lucide-react";
import {
  ActionBar,
  Avatar,
  Banner,
  Button,
  EmptyState,
  ListRow,
  ProgressBar,
  Rating,
  SectionTitle,
} from "@/components/ui";
import { ratingsService } from "@/services/ratingsService";
import { identityService } from "@/services/identityService";
import { ConfirmIdentity } from "@/components/identity/ConfirmIdentity";
import { RatingError } from "@/services/ratingErrors";
import { formatDateHeadingRu, formatTimeOrTbd } from "@/lib/date";
import {
  buildSubmission,
  cardValues,
  clearDraft,
  confirmCard,
  editCard,
  loadDraft,
  forgetMe,
  loadMe,
  saveDraft,
  saveMe,
  whoView,
  type Draft,
} from "@/lib/ratingDraft";
import {
  PLAYER_SKILL_FIELDS,
  PLAYER_SKILL_LABEL_ALL,
  PLAYER_VOLLEY_SKILL_FIELDS,
  type PlayerSkillField,
  type DeviceMe,
  type RatingSession,
  type SkillScores,
} from "@/types/domain";

type Step = "who" | "confirm" | "card" | "summary" | "done";

/**
 * The device's player, checked against the server. A definite «no» (expired,
 * forgotten, merged) forgets the device; a network error only skips it for now.
 */
async function verifiedMe(): Promise<DeviceMe | null> {
  const stored = loadMe();
  if (!stored) return null;
  let playerId: string | null;
  try {
    playerId = await identityService.check(stored.secret);
  } catch {
    return null;
  }
  if (playerId !== stored.playerId) {
    forgetMe();
    return null;
  }
  return stored;
}

const CLOSED_TEXT = {
  not_yet: { title: "Оценка откроется в день игры", icon: Hourglass },
  closed: { title: "Оценка закрыта", icon: Lock },
  cancelled: { title: "Игра отменена", icon: Ban },
} as const;

export default function RateGamePage() {
  const { id = "" } = useParams<{ id: string }>();
  const [session, setSession] = useState<RatingSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<Step>("who");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sending, setSending] = useState(false);
  // The player this device is confirmed for (checked on load); only they skip the confirm step.
  const [me, setMe] = useState<DeviceMe | null>(null);
  // Whose name «Кто ты?» offers alone; «Это не я» clears it.
  const [remembered, setRemembered] = useState<string | null>(null);
  // Who is being confirmed on the "confirm" step, and where to go after.
  const [confirming, setConfirming] = useState<string | null>(null);
  const [afterConfirm, setAfterConfirm] = useState<"card" | "summary">("card");

  const load = useCallback(async () => {
    try {
      const [s, checked] = await Promise.all([ratingsService.getSession(id), verifiedMe()]);
      setSession(s);
      setMe(checked);
      setRemembered(checked?.playerId ?? null);
      const saved = loadDraft(id);
      const rater = s?.players.find((p) => p.id === saved?.raterId);
      if (saved && rater && !rater.already_rated) {
        setDraft(saved);
        if (checked?.playerId === saved.raterId) {
          setStep("card");
        } else {
          setConfirming(saved.raterId);
          setAfterConfirm("card");
          setStep("confirm");
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить игру");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const others = useMemo(
    () => (session && draft ? session.players.filter((p) => p.id !== draft.raterId) : []),
    [session, draft],
  );

  function update(next: Draft) {
    setDraft(next);
    saveDraft(id, next);
  }

  /** Reload the session after the roster changed; drop players who are no longer listed. */
  async function reconcile(current: Draft) {
    const fresh = await ratingsService.getSession(id).catch(() => null);
    if (!fresh) return;
    setSession(fresh);
    const ids = new Set(fresh.players.map((p) => p.id));
    if (!ids.has(current.raterId)) {
      clearDraft(id);
      setDraft(null);
      setStep("who");
      setError("Тебя больше нет в списке пришедших на эту игру");
      return;
    }
    const keep = <T,>(rec: Record<string, T> | undefined) =>
      Object.fromEntries(Object.entries(rec ?? {}).filter(([pid]) => ids.has(pid)));
    const others = fresh.players.filter((p) => p.id !== current.raterId);
    update({
      ...current,
      scores: keep(current.scores),
      edits: keep(current.edits),
      index: Math.min(current.index, Math.max(0, others.length - 1)),
    });
  }

  /** «Это не я»: the device forgets its player here and on the server (in the background). */
  function notMe() {
    const stored = loadMe();
    if (stored) identityService.forget(stored.secret).catch(() => {});
    forgetMe();
    setMe(null);
    setRemembered(null);
  }

  function startCards(playerId: string) {
    setError(null);
    update({ raterId: playerId, index: 0, scores: {} });
    setStep("card");
  }

  function pickMe(playerId: string) {
    if (me?.playerId === playerId) {
      startCards(playerId);
      return;
    }
    setError(null);
    setConfirming(playerId);
    setAfterConfirm("card");
    setStep("confirm");
  }

  function onConfirmed(next: DeviceMe) {
    // Confirmed as someone else: the old secret is withdrawn on the server (in the background).
    const old = loadMe();
    if (old && old.secret !== next.secret) identityService.forget(old.secret).catch(() => {});
    saveMe(next);
    setMe(next);
    setRemembered(next.playerId);
    setConfirming(null);
    setError(null);
    if (draft?.raterId === next.playerId) setStep(afterConfirm);
    else startCards(next.playerId);
  }

  /** «Это не я» on the confirm step: back to the full list; a draft for that name is dropped. */
  function confirmNotMe() {
    if (draft && draft.raterId === confirming) {
      clearDraft(id);
      setDraft(null);
    }
    setConfirming(null);
    setRemembered(null);
    setError(null);
    setStep("who");
  }

  async function send() {
    if (!draft) return;
    if (me?.playerId !== draft.raterId) {
      setConfirming(draft.raterId);
      setAfterConfirm("summary");
      setStep("confirm");
      return;
    }
    setSending(true);
    setError(null);
    try {
      await ratingsService.submit(id, me.secret, buildSubmission(others.map((p) => p.id), draft.scores));
      clearDraft(id);
      setStep("done");
    } catch (e) {
      if (e instanceof RatingError && e.code === "already_rated") {
        clearDraft(id);
        setDraft(null);
        setStep("who");
        setError("С этого имени уже оценили эту игру");
        await load();
      } else if (e instanceof RatingError && e.code === "invalid_identity") {
        // The confirmation expired or was withdrawn: confirm again, the draft stays.
        forgetMe();
        setMe(null);
        setRemembered(null);
        setConfirming(draft.raterId);
        setAfterConfirm("summary");
        setStep("confirm");
        setError("Подтверди ещё раз, что это ты");
      } else if (e instanceof RatingError && e.code === "update_required") {
        setError("Обнови страницу — сайт обновился");
      } else if (e instanceof RatingError && e.code === "rating_closed") {
        setError("Оценка уже закрыта");
      } else if (e instanceof RatingError && e.code === "not_attended") {
        // The admin changed who attended while this person was rating.
        setError("Список пришедших изменился — проверь оценки и отправь ещё раз");
        await reconcile(draft);
      } else {
        setError("Не удалось отправить. Проверьте интернет и попробуйте ещё раз");
      }
    } finally {
      setSending(false);
    }
  }

  const brand = (
    <div className="flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-[15px] font-semibold text-muted">
        <span className="flex size-8 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <Volleyball className="size-4" />
        </span>
        Оценка игры
      </div>
      <Link
        to={`/games/${id}/view`}
        className="-mr-2 inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-muted hover:text-foreground"
      >
        К игре
      </Link>
    </div>
  );

  if (loading) return <Shell><RateWhoSkeleton brand={brand} /></Shell>;
  if (!session) {
    return (
      <Shell>
        <EmptyState title="Игра не найдена" description={error ?? "Проверьте ссылку"} icon={Volleyball} />
      </Shell>
    );
  }

  const header = (
    <div className="mb-5">
      {brand}
      <h1 className="mt-3 text-[28px] font-bold leading-tight tracking-tight">
        {formatDateHeadingRu(session.game.game_date)}
      </h1>
      <p className="mt-1 text-[15px] text-muted">
        {[formatTimeOrTbd(session.game.start_time, session.game.end_time), session.game.venue_name]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </div>
  );

  if (session.window !== "open") {
    const t = CLOSED_TEXT[session.window];
    return (
      <Shell>
        {header}
        <EmptyState
          title={t.title}
          icon={t.icon}
          action={
            <Button asChild variant="secondary">
              <Link to="/stats">Статистика игроков</Link>
            </Button>
          }
        />
      </Shell>
    );
  }

  if (step === "done") {
    return (
      <Shell>
        {header}
        <EmptyState
          title="Спасибо!"
          description="Оценки сохранены. Средние обновятся в статистике."
          icon={PartyPopper}
          action={
            <Button asChild>
              <Link to="/stats">Открыть статистику</Link>
            </Button>
          }
        />
      </Shell>
    );
  }

  const confirmingPlayer = step === "confirm" ? session.players.find((p) => p.id === confirming) : undefined;
  if (confirmingPlayer) {
    return (
      <Shell>
        {header}
        {error && <Banner tone="danger" className="mb-3">{error}</Banner>}
        <ConfirmIdentity
          key={confirmingPlayer.id}
          playerName={confirmingPlayer.full_name}
          playerId={confirmingPlayer.id}
          onConfirmed={onConfirmed}
          onNotMe={confirmNotMe}
        />
      </Shell>
    );
  }

  if (step === "who" || step === "confirm" || !draft) {
    const view = whoView(session.players, remembered);
    const offered = view.kind === "all" ? null : session.players.find((p) => p.id === view.playerId)!;
    const notMeLink = (
      <Button variant="ghost" size="sm" className="mt-2 self-start" onClick={notMe}>
        Это не я
      </Button>
    );
    if (view.kind === "done" && offered) {
      return (
        <Shell>
          {header}
          {error && <Banner tone="danger" className="mb-3">{error}</Banner>}
          <EmptyState
            title="Ты уже оценил эту игру"
            description={offered.full_name}
            icon={CircleCheck}
            action={
              <Button asChild variant="secondary">
                <Link to="/stats">Статистика игроков</Link>
              </Button>
            }
          />
          {notMeLink}
        </Shell>
      );
    }
    const list = offered ? [offered] : session.players;
    return (
      <Shell>
        {header}
        {error && <Banner tone="danger" className="mb-3">{error}</Banner>}
        <SectionTitle>Кто ты?</SectionTitle>
        {list.length === 0 ? (
          <p className="py-6 text-[15px] text-muted">На этой игре ещё никого не отметили как пришедших.</p>
        ) : (
          <div className="flex flex-col">
            {list.map((p) => (
              <ListRow
                key={p.id}
                onClick={p.already_rated ? undefined : () => pickMe(p.id)}
                muted={p.already_rated}
                leading={<Avatar name={p.full_name} />}
                title={p.full_name}
                subtitle={
                  p.already_rated ? (
                    <span className="inline-flex items-center gap-1">
                      <Check className="size-3.5" aria-hidden />
                      уже оценил
                    </span>
                  ) : offered ? "это ты в прошлый раз" : undefined
                }
              />
            ))}
            {offered && notMeLink}
          </div>
        )}
      </Shell>
    );
  }

  if (step === "summary") {
    const rated = others.filter((p) => typeof draft.scores[p.id] === "object").length;
    return (
      <Shell>
        {header}
        {error && <Banner tone="danger" className="mb-3">{error}</Banner>}
        <div className="rounded-[20px] bg-surface-secondary p-5 text-center">
          <div className="text-[22px] font-bold">Готово!</div>
          <div className="mt-1 text-[15px] text-muted">
            Оценено {rated} из {others.length}
            {others.length - rated > 0 && `, пропущено ${others.length - rated}`}
          </div>
        </div>
        <ActionBar>
          <Button variant="secondary" size="lg" onClick={() => setStep("card")} disabled={sending}>
            <ArrowLeft />
            Назад
          </Button>
          <Button size="lg" className="flex-1" loading={sending} onClick={() => void send()}>
            <Check />
            Отправить
          </Button>
        </ActionBar>
      </Shell>
    );
  }

  // step === "card"
  const index = Math.min(draft.index, Math.max(0, others.length - 1));
  const ratee = others[index];
  if (!ratee) {
    // Nobody else came: go straight to the summary.
    return (
      <Shell>
        {header}
        <p className="py-6 text-[15px] text-muted">Оценивать некого — кроме тебя никто не отмечен.</p>
        <Button onClick={() => setStep("summary")}>Дальше</Button>
      </Shell>
    );
  }
  const values: SkillScores = cardValues(draft, ratee.id, ratee.skills);

  function setScore(field: PlayerSkillField, v: number) {
    if (!draft) return;
    update(editCard(draft, ratee.id, { ...values, [field]: v }));
  }
  function go(nextIndex: number, mark: SkillScores | "skip") {
    if (!draft) return;
    const next = confirmCard(draft, ratee.id, mark);
    if (nextIndex >= others.length) {
      update({ ...next, index: others.length - 1 });
      setStep("summary");
    } else {
      update({ ...next, index: nextIndex });
    }
    window.scrollTo({ top: 0 });
  }

  return (
    <Shell>
      {header}
      <div className="mb-2 flex items-center justify-between text-sm text-muted">
        <span>
          Игрок {index + 1} из {others.length}
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setDraft(null);
            clearDraft(id);
            notMe();
            setStep("who");
          }}
        >
          Это не я
        </Button>
      </div>
      <ProgressBar value={index} max={others.length} label="Прогресс оценки" tone="accent" />

      <div key={ratee.id} className="anim-pop-in mt-5 flex items-center gap-3">
        <Avatar name={ratee.full_name} size="lg" />
        <div className="min-w-0">
          <div className="truncate text-[22px] font-bold leading-tight">{ratee.full_name}</div>
          <div className="text-sm text-muted">
            {ratee.has_skills ? "Поменяй то, что сегодня бросилось в глаза" : "Оценок ещё мало — поставь, как видишь"}
          </div>
        </div>
      </div>

      {[
        { title: "Общие", fields: PLAYER_SKILL_FIELDS },
        { title: "Волейбольные", fields: PLAYER_VOLLEY_SKILL_FIELDS },
      ].map((group) => (
        <section key={group.title}>
          <SectionTitle>{group.title}</SectionTitle>
          <div className="flex flex-col gap-3">
            {group.fields.map((f) => (
              <Rating
                key={`${ratee.id}:${f}`}
                label={`${ratee.full_name}: ${PLAYER_SKILL_LABEL_ALL[f]}`}
                caption={PLAYER_SKILL_LABEL_ALL[f]}
                value={values[f]}
                onChange={(v) => setScore(f, v)}
              />
            ))}
          </div>
        </section>
      ))}

      <ActionBar>
        {index > 0 && (
          <Button variant="secondary" size="lg" onClick={() => update({ ...draft, index: index - 1 })} aria-label="Назад">
            <ArrowLeft />
          </Button>
        )}
        <Button variant="secondary" size="lg" className="min-w-0 flex-1 px-3" onClick={() => go(index + 1, "skip")}>
          Пропустить
        </Button>
        <Button size="lg" className="min-w-0 flex-1 px-3" onClick={() => go(index + 1, values)}>
          Дальше
          <ArrowRight className="max-[359px]:hidden" />
        </Button>
      </ActionBar>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full bg-background px-4 pt-6">
      <div className="mx-auto flex min-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col">{children}</div>
    </div>
  );
}
