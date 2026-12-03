import type * as Real from "../services/playersService";
import type { Player } from "@/types/domain";
import { db, sleep, uid } from "./data";
import { effectiveFor } from "./derived";

export const playersService: typeof Real.playersService = {
  async listEffectiveSkills() {
    await sleep();
    return db.players.map(effectiveFor);
  },
  async list(options) {
    await sleep();
    const term = options?.search?.trim().toLowerCase();
    return db.players
      .filter((p) => !options?.onlyActive || p.is_active)
      .filter(
        (p) =>
          !term ||
          p.full_name.toLowerCase().includes(term) ||
          (p.telegram_username ?? "").toLowerCase().includes(term),
      )
      .sort(
        (a, b) =>
          Number(b.is_active) - Number(a.is_active) ||
          a.full_name.localeCompare(b.full_name, "ru"),
      );
  },
  async getById(id) {
    await sleep();
    return db.players.find((p) => p.id === id) ?? null;
  },
  async create(payload) {
    await sleep();
    const now = new Date().toISOString();
    const p = {
      id: uid("p"),
      is_active: true,
      notes: null,
      phone: null,
      positions: [],
      telegram_url: null,
      telegram_username: null,
      skill_attack: null,
      skill_block: null,
      skill_intelligence: null,
      skill_jumping: null,
      skill_power: null,
      skill_reception: null,
      skill_serve: null,
      skill_set: null,
      skill_speed: null,
      skill_stamina: null,
      skill_technique: null,
      created_at: now,
      updated_at: now,
      ...payload,
    } as Player;
    db.players.push(p);
    return p;
  },
  async update(id, payload) {
    await sleep();
    const p = db.players.find((x) => x.id === id)!;
    Object.assign(p, payload);
    return p;
  },
  async setActive(id, isActive) {
    return playersService.update(id, { is_active: isActive });
  },
  async remove(id) {
    await sleep();
    db.players = db.players.filter((p) => p.id !== id);
  },
};
