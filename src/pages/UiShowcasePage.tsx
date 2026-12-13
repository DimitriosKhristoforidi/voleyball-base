/**
 * /ui — showcase of every UI library element in all its states.
 * Mounted only in dev and mock mode (see App.tsx); not part of production.
 */
import { useState, type ReactNode } from "react";
import { Banknote, Check, ChevronLeft, Ellipsis, Moon, Plus, Send, Sun, Trash2, Users } from "lucide-react";
import {
  QrCode,
  ScorePad,
  ActionBar,
  AppInput,
  AppModal,
  AppSelect,
  AppSwitch,
  Avatar,
  Banner,
  Button,
  Card,
  Chip,
  ConfirmDialog,
  DateField,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  IconButton,
  ListRow,
  Skeleton,
  SkeletonGroup,
  SkeletonList,
  SkeletonScreenHeader,
  Pill,
  PillGroup,
  ProgressBar,
  Rating,
  ScreenHeader,
  useRevealAfterLoad,
  ButtonStack,
  SearchField,
  SectionTitle,
  Segmented,
  Sheet,
  SheetContent,
  SheetTitle,
  TapToggle,
  TimeField,
} from "@/components/ui";
import { useTheme } from "@/lib/theme";

export default function UiShowcasePage() {
  const { theme, toggleTheme } = useTheme();
  const [here, setHere] = useState(true);
  const [paid, setPaid] = useState(false);
  const [filter, setFilter] = useState("all");
  const [method, setMethod] = useState<string | null>("cash");
  const [tab, setTab] = useState("players");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [select, setSelect] = useState<string | null>("v1");
  const [sw, setSw] = useState(true);
  const [time, setTime] = useState("20:00");
  const [endTime, setEndTime] = useState("20:10");
  const [date, setDate] = useState("");
  const [rating, setRating] = useState<number | null>(7);
  const [modal, setModal] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [score, setScore] = useState<[number, number]>([0, 0]);

  return (
    <div className="min-h-screen bg-background px-4 py-6 text-foreground sm:px-6">
      <div className="mx-auto max-w-[720px]">
        <ScreenHeader
          title="Библиотека UI"
          subtitle="Все элементы интерфейса. Новые экраны собираются только из них."
          actions={
            <IconButton label={theme === "dark" ? "Светлая тема" : "Тёмная тема"} onClick={toggleTheme}>
              {theme === "dark" ? <Sun /> : <Moon />}
            </IconButton>
          }
        />

        <Section title="Button">
          <Row>
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="money">Money</Button>
            <Button variant="danger-soft">Danger soft</Button>
            <Button variant="danger">Danger</Button>
          </Row>
          <Row>
            <Button size="sm">Small</Button>
            <Button size="md">Medium</Button>
            <Button size="lg">Large</Button>
            <Button loading>Загрузка</Button>
            <Button disabled>Disabled</Button>
          </Row>
        </Section>

        <Section title="IconButton">
          <Row>
            <IconButton label="Назад">
              <ChevronLeft />
            </IconButton>
            <IconButton label="Ещё">
              <Ellipsis />
            </IconButton>
            <IconButton label="Добавить" variant="primary">
              <Plus />
            </IconButton>
            <IconButton label="Удалить" variant="ghost">
              <Trash2 />
            </IconButton>
            <IconButton label="Добавить" size={52}>
              <Plus />
            </IconButton>
            <IconButton label="Недоступно" disabled>
              <Plus />
            </IconButton>
          </Row>
        </Section>

        <Section title="TapToggle">
          <Row>
            <TapToggle label="Пришёл" pressed={here} tone="accent" onToggle={() => setHere(!here)}>
              <Check strokeWidth={2.6} />
            </TapToggle>
            <TapToggle label="Оплатил" pressed={paid} tone="money" onToggle={() => setPaid(!paid)}>
              <Banknote />
            </TapToggle>
            <TapToggle label="Недоступно" pressed={false} tone="accent" onToggle={() => {}} disabled>
              <Check />
            </TapToggle>
          </Row>
        </Section>

        <Section title="Pill · PillGroup · Segmented">
          <Row>
            {["all", "unpaid", "absent"].map((f) => (
              <Pill key={f} variant="filter" size="sm" active={filter === f} onClick={() => setFilter(f)}>
                {{ all: "Все", unpaid: "Не оплатили · 2", absent: "Нет в зале · 2" }[f]}
              </Pill>
            ))}
          </Row>
          <Row>
            <Pill variant="primary">
              <Send />
              Составы в чат
            </Pill>
            <Pill>
              <Plus />
              Команда
            </Pill>
            <Pill disabled>Недоступно</Pill>
          </Row>
          <PillGroup
            label="Способ оплаты"
            value={method}
            allowEmpty
            onChange={setMethod}
            options={[
              { value: "cash", label: "Наличные" },
              { value: "bank_transfer", label: "Перевод" },
              { value: "other", label: "Другое" },
            ]}
          />
          <Segmented
            label="Раздел"
            value={tab}
            onChange={setTab}
            options={[
              { value: "players", label: "Игроки · 11" },
              { value: "teams", label: "Команды · 2" },
            ]}
          />
        </Section>

        <Section title="Поля">
          <AppInput label="Название" value={text} onChange={setText} placeholder="Например, Субботний волейбол" />
          <AppSelect
            label="Площадка"
            value={select}
            onChange={setSelect}
            options={[
              { id: "v1", label: "СК «Динамо»" },
              { id: "v2", label: "Школа №5" },
            ]}
          />
          <SearchField value={search} onChange={setSearch} placeholder="Имя, Telegram или телефон" />
          <AppSwitch isSelected={sw} onChange={setSw} label="Учитывать в оплате" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TimeField label="Начало" value={time} onChange={setTime} required />
            <TimeField label="Окончание (не по сетке)" value={endTime} onChange={setEndTime} />
          </div>
          <DateField label="Дата" value={date} onChange={setDate} required />
        </Section>

        <Section title="Avatar · Chip · Rating">
          <Row>
            <Avatar name="Алексей Ким" size="sm" />
            <Avatar name="Марина Ли" />
            <Avatar name="Александра Константинопольская" size="lg" />
            <Chip size="sm">Связующий</Chip>
            <Chip size="sm">Либеро</Chip>
            <Rating label="Средний" value={7.4} />
          </Row>
          <Rating label="Сила" value={rating} onChange={setRating} />
        </Section>

        <Section title="Banner">
          <Banner tone="danger">Не удалось сохранить. Проверьте соединение.</Banner>
          <Banner tone="success">Составы отправлены в Telegram</Banner>
          <Banner tone="info">Напоминание отправлено вчера в 20:15</Banner>
        </Section>

        <Section title="Card · ProgressBar">
          <Card tone="money">
            <div className="text-2xl font-bold">1 600 сом</div>
            <ProgressBar className="mt-3" value={3200} max={4800} label="Собрано" />
          </Card>
          <Card>Обычная карточка на подложке</Card>
          <Card tone="inverted">
            <div className="text-[13px] uppercase opacity-70">Ближайшая игра</div>
            <div className="text-[26px] font-bold">Ср, 2 декабря</div>
          </Card>
          <ProgressBar value={2} max={10} label="Прогресс" tone="accent" />
        </Section>

        <Section title="ScorePad · QrCode">
          <div className="flex h-56 overflow-hidden rounded-[20px]">
            <ScorePad
              label="Синие"
              value={score[0]}
              colorClass="bg-blue-500"
              onPoint={(d) => setScore(([a, b]) => [Math.max(0, a + d), b])}
            />
            <ScorePad
              label="Белые"
              value={score[1]}
              colorClass="bg-amber-500"
              onPoint={(d) => setScore(([a, b]) => [a, Math.max(0, b + d)])}
            />
          </div>
          <p className="text-sm text-muted">Тап или свайп вверх — +1, свайп вниз — −1.</p>
          <QrCode value="https://voleyball-base.vercel.app/board/demo-board" label="QR табло" size={160} />
        </Section>

        <Section title="ListRow · SectionTitle">
          <SectionTitle action={<span className="text-sm text-muted">Действие</span>}>Заголовок секции</SectionTitle>
          <div>
            <ListRow onClick={() => {}} leading={<Avatar name="Данияр Асанов" />} title="Данияр Асанов" subtitle="должен 480 сом · Белые" />
            <ListRow onClick={() => {}} title="Ср, 9 декабря" subtitle="20:00 – 22:00 · Школа №5" trailing={<span className="text-sm text-muted">0 игроков</span>} />
            <ListRow title="Неактивная строка" subtitle="muted" muted />
          </div>
        </Section>

        <Section title="ButtonStack · несколько действий в карточке">
          <Card>
            <ButtonStack>
              <Button variant="money">Отметить оплату · 480 сом</Button>
              <Button variant="ghost">Отклонить</Button>
            </ButtonStack>
          </Card>
        </Section>

        <Section title="EmptyState">
          <EmptyState title="Участников пока нет" description="Добавьте игроков из списка" icon={Users} action={<Button>Добавить игроков</Button>} />
        </Section>

        <Section title="Skeleton · загрузка экрана">
          <SkeletonGroup>
            <SkeletonScreenHeader subtitle actions={1} />
            <SkeletonList rows={2} leading="avatar" trailing="text" />
            <SkeletonList rows={2} leading="date" trailing="stack" />
            <SkeletonList rows={1} leading="index" trailing="switch" subtitle={false} />
            <SkeletonList rows={1} leading="avatar" trailing="buttons" />
          </SkeletonGroup>
          <Card>
            <Skeleton className="h-3 w-16" />
            <Skeleton className="mt-3 h-24 w-full rounded-2xl" />
          </Card>
          <ScreenHeader title="Шапка настоящая" subtitle={<Skeleton inline className="h-4 w-24" />} />
        </Section>

        <Section title="Появление после загрузки · anim-enter, anim-stagger">
          <RevealDemo />
        </Section>

        <Section title="Модалка · Шторка · Меню · Подтверждение">
          <Row>
            <Button variant="secondary" onClick={() => setModal(true)}>
              Модалка
            </Button>
            <Button variant="secondary" onClick={() => setSheet(true)}>
              Шторка
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary">Меню</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem>
                  <Send />
                  Пункт меню
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <Trash2 />
                  Ещё пункт
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="danger-soft" onClick={() => setConfirm(true)}>
              Подтверждение
            </Button>
          </Row>
        </Section>

        <Section title="ActionBar">
          <ActionBar>
            <Button size="lg" className="flex-1">
              <Send />
              Напомнить в чат
            </Button>
            <IconButton label="Добавить" size={52}>
              <Plus />
            </IconButton>
          </ActionBar>
        </Section>
      </div>

      <AppModal
        isOpen={modal}
        onOpenChange={setModal}
        title="Модалка"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>
              Отмена
            </Button>
            <Button onClick={() => setModal(false)}>Сохранить</Button>
          </>
        }
      >
        На телефоне — шторка снизу, на компьютере — диалог по центру.
      </AppModal>
      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent side="auto" aria-describedby={undefined}>
          <div className="p-5">
            <SheetTitle className="text-lg font-bold">Шторка</SheetTitle>
            <p className="mt-2 text-muted">Снизу на телефоне, справа на компьютере.</p>
          </div>
        </SheetContent>
      </Sheet>
      <ConfirmDialog
        isOpen={confirm}
        title="Удалить игру?"
        description="Игра и все её участники будут удалены."
        destructive
        confirmLabel="Удалить"
        onConfirm={() => setConfirm(false)}
        onClose={() => setConfirm(false)}
      />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-muted">{title}</h2>
      <div className="flex flex-col gap-3">{children}</div>
    </section>
  );
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

/** Replays the loading → content step: skeleton, then rows with the ladder. */
function RevealDemo() {
  const [loading, setLoading] = useState(false);
  const reveal = useRevealAfterLoad(loading);
  function replay() {
    setLoading(true);
    setTimeout(() => setLoading(false), 800);
  }
  return (
    <div>
      <Button variant="secondary" onClick={replay}>
        Показать появление
      </Button>
      <div className="mt-3">
        {loading ? (
          <SkeletonGroup>
            <SkeletonList rows={4} leading="avatar" />
          </SkeletonGroup>
        ) : (
          <div className={reveal ? "anim-stagger" : undefined}>
            {["Аня", "Бека", "Дима", "Эрлан"].map((n) => (
              <ListRow key={n} leading={<Avatar name={n} />} title={n} subtitle="доигровщик" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
