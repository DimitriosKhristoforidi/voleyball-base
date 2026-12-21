# Модель данных

Схема базы Supabase (Postgres) на 2026-12-21. Источник правды —
`supabase/tests/base_schema.sql` (исходные таблицы) плюс все миграции
`supabase/migrations/` по порядку. Бизнес-смысл полей и правил — в разделе
«Предметные правила» [CLAUDE.md](../CLAUDE.md).

## Схема связей

```
venues 1─* games 1─* game_participants *─1 players
                │                               │
                ├─* game_teams 1─* game_team_members *─┤
                │        │                             │
                ├─* game_rounds (team_a, team_b) ──────┤
                │        └─* game_round_players ───────┤
                ├─1 game_board_links                   │
                ├─* rating_submissions (rater) ────────┤
                │        └─* player_ratings (ratee) ───┤
                │                                      │
payment_receipts ─────────────────────────────────────┤
player_identity_tokens ───────────────────────────────┘
auth.users 1─1 admin_payment_qr,  auth.users 1─1 rating_log_access
```

## Таблицы

### Основные

| Таблица | Назначение | Важные поля |
| --- | --- | --- |
| `players` | Игроки группы | `full_name`, `phone`, `telegram_username`, `telegram_user_id`, `telegram_url`, `positions text[]`, `is_active`, `pending_review` (новый из Telegram), `notes` |
| `venues` | Площадки | `name`, `address`, `map_url`, `hourly_price`, `currency`, `notes` |
| `games` | Игра (вечер) | `game_date`, `start_time` (может быть пустым), `end_time`, `venue_id`, `title`, `status` (`planned`/`completed`/`cancelled`), `max_players`, `total_cost`, `price_per_player`, `cost_source` (`manual`/`venue_auto`), `notes` |
| `game_participants` | Игрок в игре | `status`, `waitlisted_at` (очередь резерва), `is_billable`, `played_minutes`, `has_paid`, `paid_amount`, `payment_method` (`cash`/`bank_transfer`/`other`), `payment_note`, `attendance_note` |

Служебные поля `games` для Telegram: `tg_message_id`, `tg_message_photo`,
`tg_with_payment`, `tg_pinned`, `tg_dirty_at` (нужно перерисовать),
`telegram_reminder_sent_at`, `rating_invite_sent_at`,
`rating_nudge_sent_at`.

**Статусы участника** (`participant_status`): `invited` (приглашён),
`confirmed` (подтвердил), `attended` (пришёл), `absent` (не пришёл),
`cancelled` (отказался), `waitlist` (в резерве).

### Команды и партии

| Таблица | Назначение | Важные поля |
| --- | --- | --- |
| `game_teams` | Вариант команды в игре | `game_id`, `name`, `color` (ключ из `teamColor.ts`), `sort_order` |
| `game_team_members` | Состав команды | PK (`team_id`, `player_id`), `position` (порядок, identity) |
| `game_rounds` | Партия | `team_a_id`, `team_b_id`, `score_a`, `score_b` (0–99), `status` (`playing`/`finished`), `started_at`, `finished_at` |
| `game_round_players` | Снимок пришедших при завершении | PK (`round_id`, `player_id`), `team_id` |
| `game_board_links` | «Табло на вечер» | PK `game_id`, `token` (уникальный) |

Команду, которая играла в партии, удалить нельзя (FK без каскада).
Удаление участника из игры историю партий не трогает: снимок хранит
`player_id`.

### Оценки и личность

| Таблица | Назначение | Важные поля |
| --- | --- | --- |
| `rating_submissions` | Одна отправка оценок игроком за игру | `game_id`, `rater_id` |
| `player_ratings` | Оценка одного игрока в отправке | `submission_id`, `game_id`, `ratee_id`, 11 полей `skill_*` (1–10) |
| `rating_log_access` | Кто видит журнал оценок | PK `user_id`, `is_owner` |
| `player_identity_tokens` | Подтверждение «Кто ты?» через бота | `player_id`, `challenge`, `secret_hash`, `status` (`pending`/`confirmed`/`declined`), `asked_user_id`, `expires_at` |
| `players_skills_archive`, `player_ratings_archive` | Архив старых ручных навыков и оценок по шкале 1–5 | только для истории |

Навыки: `skill_power`, `skill_speed`, `skill_jumping`, `skill_technique`,
`skill_stamina`, `skill_intelligence` (общие) и `skill_serve`,
`skill_block`, `skill_set`, `skill_attack`, `skill_reception`
(волейбольные).

### Деньги

| Таблица | Назначение | Важные поля |
| --- | --- | --- |
| `admin_payment_qr` | QR для оплаты у каждого админа | PK `user_id`, `bucket`, `path` (бакет `payment-qr`, папка `<user id>/`) |
| `payment_receipts` | Чек из лички бота | `player_id`, `telegram_*`, `file_id` (файл не копируем), `ocr_text`, `amounts_found`, `amount_shown`, `options`, `reason`, `participant_ids`, `amount_paid`, `answered_at`, `resolved_by`, `resolved_at` |

## Доступ (RLS)

- **`authenticated` = админ.** Видит и меняет все основные таблицы.
- **Журнал оценок** (`rating_submissions`, `player_ratings`) читают и
  удаляют только те, кто есть в `rating_log_access`; остальные админы
  получают 0 строк.
- **`admin_payment_qr`** и файлы в `payment-qr` — только свои.
- **`payment_receipts`** — админ читает, меняет только через RPC.
- **`anon`** таблиц не видит вообще, только RPC ниже.

## Функции (RPC)

Все `SECURITY DEFINER` — с `set search_path = public, pg_temp` (это
проверяет SQL-тест).

| Кому | Функции |
| --- | --- |
| `anon` + админ — публичные страницы | `get_public_games`, `get_public_game`, `get_public_stats`, `get_public_player`, `get_rating_session`, `submit_ratings` (оценщик по секрету устройства) |
| `anon` + админ — «Кто ты?» | `identity_start`, `identity_status`, `identity_check`, `identity_forget` |
| `anon` + админ — табло по ссылке | `board_get`, `board_start_round`, `board_set_score`, `board_finish_round`, `board_cancel_round` |
| Админ | `create_teams`, `start_round`, `set_round_score`, `finish_round`, `issue_board_link`, `merge_players`, `resolve_receipt`, `player_effective_skills`, `can_view_ratings`, `my_rating_access`, `list_rating_access`, `set_rating_access`, `rating_log_games` |
| Только `service_role` (бот, cron) | `telegram_rsvp`, `telegram_check_identity`, `telegram_answer_identity`, `claim_reminder_refreshes`, `claim_reminder_unpins`, `claim_rating_invites`, `claim_rating_nudges`, `release_rating_claim`, `receipt_save`, `receipt_update`, `receipt_apply`, `receipt_expire`, `receipt_player` |
| Вспомогательные | `bishkek_today`, `game_end_at`, `rsvp_closes_at`, `rating_window`, `rating_prefill`, `promote_waitlist`, `public_group_avg`, `public_player_stats`, `identity_hash` и др. |

## Триггеры

| Триггер | Что делает |
| --- | --- |
| `games_mark_tg_dirty`, `participants_mark_tg_dirty`, `players_mark_tg_dirty`, `venues_mark_tg_dirty` | Ставят `games.tg_dirty_at`, чтобы `scheduled-tasks` перерисовал закреплённое сообщение |
| `games_promote_waitlist` | При увеличении или снятии лимита поднимает резерв (пока запись открыта и игра не отменена) |
| `game_participants_drop_team_memberships` | Убирает игрока из команд игры, когда его удаляют из игры (сыгранные партии хранят снимок) |
| `game_teams_set_updated_at`, `game_rounds_touch_updated_at` | `updated_at` |

## Расписание

pg_cron задача `scheduled-tasks` (jobid 1) раз в минуту вызывает
одноимённую функцию с заголовком `x-cron-secret` из Vault
(`cron_secret`). Живёт на проде, не в миграциях; команда — в
[TELEGRAM_BOT.md](TELEGRAM_BOT.md).

## Как менять схему

1. Новая миграция `supabase/migrations/<timestamp>_<тема>.sql`.
2. SQL-тест в `supabase/tests/<тема>.test.sql`, прогон `pnpm test:sql`.
3. Обновить `src/types/database.ts` (типы) и этот документ.
4. На прод — через коннектор Supabase (`apply_migration`) только после
   «да» владельца.
