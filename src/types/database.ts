export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      game_participants: {
        Row: {
          waitlisted_at: string | null;
          attendance_note: string | null;
          created_at: string;
          game_id: string;
          has_paid: boolean;
          id: string;
          is_billable: boolean;
          paid_amount: number | null;
          payment_method: Database["public"]["Enums"]["payment_method"] | null;
          payment_note: string | null;
          played_minutes: number | null;
          player_id: string;
          status: Database["public"]["Enums"]["participant_status"];
          updated_at: string;
        };
        Insert: {
          waitlisted_at?: string | null;
          attendance_note?: string | null;
          created_at?: string;
          game_id: string;
          has_paid?: boolean;
          id?: string;
          is_billable?: boolean;
          paid_amount?: number | null;
          payment_method?: Database["public"]["Enums"]["payment_method"] | null;
          payment_note?: string | null;
          played_minutes?: number | null;
          player_id: string;
          status?: Database["public"]["Enums"]["participant_status"];
          updated_at?: string;
        };
        Update: {
          waitlisted_at?: string | null;
          attendance_note?: string | null;
          created_at?: string;
          game_id?: string;
          has_paid?: boolean;
          id?: string;
          is_billable?: boolean;
          paid_amount?: number | null;
          payment_method?: Database["public"]["Enums"]["payment_method"] | null;
          payment_note?: string | null;
          played_minutes?: number | null;
          player_id?: string;
          status?: Database["public"]["Enums"]["participant_status"];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "game_participants_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "games";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "game_participants_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      game_rounds: {
        Row: {
          id: string;
          game_id: string;
          team_a_id: string;
          team_b_id: string;
          score_a: number | null;
          score_b: number | null;
          status: "playing" | "finished";
          started_at: string;
          finished_at: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          game_id: string;
          team_a_id: string;
          team_b_id: string;
          score_a?: number | null;
          score_b?: number | null;
          status?: "playing" | "finished";
          started_at?: string;
          finished_at?: string | null;
          updated_at?: string;
        };
        Update: {
          score_a?: number | null;
          score_b?: number | null;
          status?: "playing" | "finished";
          finished_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      game_board_links: {
        Row: { game_id: string; token: string; created_at: string };
        Insert: { game_id: string; token: string; created_at?: string };
        Update: { game_id?: string; token?: string; created_at?: string };
        Relationships: [
          {
            foreignKeyName: "game_board_links_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: true;
            referencedRelation: "games";
            referencedColumns: ["id"];
          },
        ];
      };
      game_round_players: {
        Row: { round_id: string; player_id: string; team_id: string };
        Insert: { round_id: string; player_id: string; team_id: string };
        Update: { round_id?: string; player_id?: string; team_id?: string };
        Relationships: [
          {
            foreignKeyName: "game_round_players_round_id_fkey";
            columns: ["round_id"];
            isOneToOne: false;
            referencedRelation: "game_rounds";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "game_round_players_player_id_fkey";
            columns: ["player_id"];
            isOneToOne: false;
            referencedRelation: "players";
            referencedColumns: ["id"];
          },
        ];
      };
      game_teams: {
        Row: {
          color: string;
          created_at: string;
          game_id: string;
          id: string;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          color?: string;
          created_at?: string;
          game_id: string;
          id?: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          game_id?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "game_teams_game_id_fkey";
            columns: ["game_id"];
            isOneToOne: false;
            referencedRelation: "games";
            referencedColumns: ["id"];
          },
        ];
      };
      game_team_members: {
        Row: {
          team_id: string;
          player_id: string;
          created_at: string;
          position: number;
        };
        Insert: {
          team_id: string;
          player_id: string;
          created_at?: string;
        };
        Update: {
          team_id?: string;
          player_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      games: {
        Row: {
          rating_invite_sent_at: string | null;
          rating_nudge_sent_at: string | null;
          tg_message_id: number | null;
          tg_message_photo: boolean;
          tg_with_payment: boolean;
          tg_pinned: boolean;
          tg_dirty_at: string | null;
          cost_source: Database["public"]["Enums"]["cost_source"];
          created_at: string;
          end_time: string | null;
          game_date: string;
          id: string;
          max_players: number | null;
          notes: string | null;
          price_per_player: number | null;
          start_time: string | null;
          status: Database["public"]["Enums"]["game_status"];
          title: string | null;
          telegram_reminder_sent_at: string | null;
          total_cost: number | null;
          updated_at: string;
          venue_id: string | null;
        };
        Insert: {
          rating_invite_sent_at?: string | null;
          rating_nudge_sent_at?: string | null;
          tg_message_id?: number | null;
          tg_message_photo?: boolean;
          tg_with_payment?: boolean;
          tg_pinned?: boolean;
          tg_dirty_at?: string | null;
          cost_source?: Database["public"]["Enums"]["cost_source"];
          created_at?: string;
          end_time?: string | null;
          game_date: string;
          id?: string;
          max_players?: number | null;
          notes?: string | null;
          price_per_player?: number | null;
          start_time?: string | null;
          status?: Database["public"]["Enums"]["game_status"];
          title?: string | null;
          telegram_reminder_sent_at?: string | null;
          total_cost?: number | null;
          updated_at?: string;
          venue_id?: string | null;
        };
        Update: {
          rating_invite_sent_at?: string | null;
          rating_nudge_sent_at?: string | null;
          tg_message_id?: number | null;
          tg_message_photo?: boolean;
          tg_with_payment?: boolean;
          tg_pinned?: boolean;
          tg_dirty_at?: string | null;
          cost_source?: Database["public"]["Enums"]["cost_source"];
          created_at?: string;
          end_time?: string | null;
          game_date?: string;
          id?: string;
          max_players?: number | null;
          notes?: string | null;
          price_per_player?: number | null;
          start_time?: string | null;
          status?: Database["public"]["Enums"]["game_status"];
          title?: string | null;
          telegram_reminder_sent_at?: string | null;
          total_cost?: number | null;
          updated_at?: string;
          venue_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "games_venue_id_fkey";
            columns: ["venue_id"];
            isOneToOne: false;
            referencedRelation: "venues";
            referencedColumns: ["id"];
          },
        ];
      };
      players: {
        Row: {
          created_at: string;
          full_name: string;
          id: string;
          is_active: boolean;
          notes: string | null;
          phone: string | null;
          positions: string[] | null;
          telegram_url: string | null;
          telegram_username: string | null;
          telegram_user_id: number | null;
          pending_review: boolean;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          full_name: string;
          id?: string;
          is_active?: boolean;
          notes?: string | null;
          phone?: string | null;
          positions?: string[] | null;
          telegram_url?: string | null;
          telegram_username?: string | null;
          telegram_user_id?: number | null;
          pending_review?: boolean;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          full_name?: string;
          id?: string;
          is_active?: boolean;
          notes?: string | null;
          phone?: string | null;
          positions?: string[] | null;
          telegram_url?: string | null;
          telegram_username?: string | null;
          telegram_user_id?: number | null;
          pending_review?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      rating_submissions: {
        Row: {
          id: string;
          game_id: string;
          rater_id: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      player_ratings: {
        Row: {
          id: string;
          submission_id: string;
          game_id: string;
          ratee_id: string;
          skill_power: number;
          skill_speed: number;
          skill_jumping: number;
          skill_technique: number;
          skill_stamina: number;
          skill_intelligence: number;
          skill_serve: number;
          skill_block: number;
          skill_set: number;
          skill_attack: number;
          skill_reception: number;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      payment_receipts: {
        Row: {
          id: string;
          player_id: string | null;
          telegram_user_id: number | null;
          telegram_chat_id: number;
          telegram_message_id: number;
          file_id: string;
          file_unique_id: string;
          mime: string | null;
          ocr_text: string | null;
          amounts_found: number[] | null;
          amount_shown: number | null;
          options: unknown;
          question_message_id: number | null;
          status:
            | "new"
            | "auto_paid"
            | "awaiting_choice"
            | "paid_by_choice"
            | "needs_review"
            | "no_debt"
            | "resolved"
            | "dismissed";
          reason: string | null;
          participant_ids: string[];
          amount_paid: number | null;
          created_at: string;
          answered_at: string | null;
          resolved_by: string | null;
          resolved_at: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      admin_payment_qr: {
        Row: {
          user_id: string;
          bucket: string;
          path: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          bucket?: string;
          path: string;
          updated_at?: string;
        };
        Update: {
          bucket?: string;
          path?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      venues: {
        Row: {
          address: string | null;
          created_at: string;
          currency: string;
          hourly_price: number | null;
          id: string;
          map_url: string | null;
          name: string;
          notes: string | null;
          updated_at: string;
        };
        Insert: {
          address?: string | null;
          created_at?: string;
          currency?: string;
          hourly_price?: number | null;
          id?: string;
          map_url?: string | null;
          name: string;
          notes?: string | null;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          created_at?: string;
          currency?: string;
          hourly_price?: number | null;
          id?: string;
          map_url?: string | null;
          name?: string;
          notes?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      set_round_score: {
        Args: { p_round_id: string; p_score_a: number; p_score_b: number };
        Returns: undefined;
      };
      issue_board_link: {
        Args: { p_game_id: string };
        Returns: string;
      };
      board_get: {
        Args: { p_token: string };
        Returns: Json;
      };
      board_start_round: {
        Args: { p_token: string; p_team_a: string; p_team_b: string };
        Returns: string;
      };
      board_set_score: {
        Args: { p_token: string; p_round_id: string; p_score_a: number; p_score_b: number };
        Returns: undefined;
      };
      board_finish_round: {
        Args: { p_token: string; p_round_id: string; p_score_a: number; p_score_b: number };
        Returns: undefined;
      };
      board_cancel_round: {
        Args: { p_token: string; p_round_id: string };
        Returns: undefined;
      };
      create_teams: {
        Args: { p_game_id: string; p_teams: Json };
        Returns: Database["public"]["Tables"]["game_teams"]["Row"][];
      };
      get_public_game: {
        Args: { p_game_id: string };
        Returns: Json;
      };
      get_public_games: {
        Args: Record<string, never>;
        Returns: Json;
      };
      get_rating_session: {
        Args: { p_game_id: string };
        Returns: Json;
      };
      submit_ratings: {
        Args: { p_game_id: string; p_secret: string; p_ratings: Json };
        Returns: Json;
      };
      identity_start: {
        Args: { p_player_id: string };
        Returns: Json;
      };
      identity_status: {
        Args: { p_challenge: string; p_secret: string };
        Returns: Json;
      };
      identity_check: {
        Args: { p_secret: string };
        Returns: Json;
      };
      identity_forget: {
        Args: { p_secret: string };
        Returns: undefined;
      };
      get_public_stats: {
        Args: Record<string, never>;
        Returns: Json;
      };
      get_public_player: {
        Args: { p_player_id: string };
        Returns: Json;
      };
      my_rating_access: {
        Args: Record<string, never>;
        Returns: Json;
      };
      list_rating_access: {
        Args: Record<string, never>;
        Returns: { user_id: string; email: string; can_view: boolean; is_owner: boolean }[];
      };
      rating_log_games: {
        Args: Record<string, never>;
        Returns: { game_id: string; game_date: string; start_time: string | null; venue_name: string | null; raters: number }[];
      };
      start_round: {
        Args: { p_game_id: string; p_team_a: string; p_team_b: string };
        Returns: string;
      };
      finish_round: {
        Args: { p_round_id: string; p_score_a: number; p_score_b: number };
        Returns: undefined;
      };
      resolve_receipt: {
        Args: {
          p_id: string;
          p_status: "resolved" | "dismissed";
          p_player_id?: string | null;
          p_participant_ids?: string[] | null;
        };
        Returns: undefined;
      };
      merge_players: {
        Args: { p_from: string; p_into: string };
        Returns: undefined;
      };
      set_rating_access: {
        Args: { p_user_id: string; p_can_view: boolean };
        Returns: undefined;
      };
      player_effective_skills: {
        Args: Record<string, never>;
        Returns: {
          player_id: string;
          skill_power: number | null;
          skill_speed: number | null;
          skill_jumping: number | null;
          skill_technique: number | null;
          skill_stamina: number | null;
          skill_intelligence: number | null;
          skill_serve: number | null;
          skill_block: number | null;
          skill_set: number | null;
          skill_attack: number | null;
          skill_reception: number | null;
          peer_count: number;
          source: string;
        }[];
      };
    };
    // NOTE: `cost_source` is a CHECK-constrained text column in Postgres,
    // not a real Postgres enum. We model it as a TS literal type here for safety.
    Enums: {
      cost_source: "manual" | "venue_auto";
      game_status: "planned" | "completed" | "cancelled";
      participant_status:
        | "invited"
        | "confirmed"
        | "attended"
        | "absent"
        | "waitlist"
        | "cancelled";
      payment_method: "cash" | "bank_transfer" | "other";
    };
    CompositeTypes: Record<string, never>;
  };
};
