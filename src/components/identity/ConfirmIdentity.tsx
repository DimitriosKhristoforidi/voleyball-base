import { useEffect, useRef } from "react";
import { Send } from "lucide-react";
import { Avatar, Banner, Button, ButtonStack, Skeleton } from "@/components/ui";
import type { DeviceMe } from "@/types/domain";
import { useIdentityConfirm } from "./useIdentityConfirm";

/** «Подтверди, что это ты»: confirmation of the chosen player through the Telegram bot. */
export function ConfirmIdentity({
  playerName,
  playerId,
  onConfirmed,
  onNotMe,
  onNoTelegram,
}: {
  playerName: string;
  playerId: string;
  onConfirmed: (me: DeviceMe) => void;
  onNotMe: () => void;
  onNoTelegram?: () => void;
}) {
  const { state, retry, abandon } = useIdentityConfirm(playerId, onConfirmed);
  const notMeClick = () => {
    abandon();
    onNotMe();
  };

  const onNoTelegramRef = useRef(onNoTelegram);
  onNoTelegramRef.current = onNoTelegram;
  useEffect(() => {
    if (state.kind === "no_telegram") onNoTelegramRef.current?.();
  }, [state.kind]);

  const notMe = (
    <Button variant="secondary" onClick={notMeClick}>
      Это не я
    </Button>
  );
  const retryAndNotMe = (
    <ButtonStack>
      <Button onClick={retry}>Попробовать снова</Button>
      {notMe}
    </ButtonStack>
  );

  let body;
  switch (state.kind) {
    case "starting":
      body = <Skeleton className="h-11 w-full rounded-full" />;
      break;
    case "waiting": {
      const { link, rejected } = state;
      body = (
        <div className="flex flex-col gap-3">
          {rejected && (
            <Banner tone="danger">
              {rejected.reason === "linked_to_other"
                ? rejected.otherName
                  ? `Твой Telegram привязан к игроку ${rejected.otherName}`
                  : "Твой Telegram привязан к другому игроку"
                : `Этот Telegram не связан с ${playerName}`}
            </Banner>
          )}
          {link ? (
            <ButtonStack>
              <Button asChild>
                <a href={link} target="_blank" rel="noopener noreferrer">
                  <Send aria-hidden />
                  Подтвердить в Telegram
                </a>
              </Button>
              {notMe}
            </ButtonStack>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">Подтверждение временно недоступно</p>
              <ButtonStack>{notMe}</ButtonStack>
            </>
          )}
          {link && <p className="text-center text-sm text-muted-foreground">Жду подтверждения…</p>}
        </div>
      );
      break;
    }
    case "no_telegram":
      body = onNoTelegram ? null : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Этот профиль не связан с Telegram. Нажми «Иду» в чате под напоминанием или попроси админа вписать твой ник
          </p>
          <ButtonStack>{notMe}</ButtonStack>
        </div>
      );
      break;
    case "declined":
    case "expired":
    case "too_many": {
      const text = {
        declined: "Вход отменён в Telegram",
        expired: "Ссылка устарела",
        too_many: "Слишком много попыток, подожди 10 минут",
      }[state.kind];
      body = (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{text}</p>
          {retryAndNotMe}
        </div>
      );
      break;
    }
    case "error":
      body = (
        <div className="flex flex-col gap-3">
          <Banner tone="danger">{state.message}</Banner>
          {retryAndNotMe}
        </div>
      );
      break;
  }

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Подтверди, что это ты</h2>
      <div className="flex items-center gap-3">
        <Avatar name={playerName} />
        <span className="font-medium">{playerName}</span>
      </div>
      {body}
    </div>
  );
}
