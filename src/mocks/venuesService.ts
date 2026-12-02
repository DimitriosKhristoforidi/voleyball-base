import type * as Real from "../services/venuesService";
import type { Venue } from "@/types/domain";
import { db, sleep, uid } from "./data";

export const venuesService: typeof Real.venuesService = {
  async list() {
    await sleep();
    return [...db.venues].sort((a, b) => a.name.localeCompare(b.name, "ru"));
  },
  async getById(id) {
    await sleep();
    return db.venues.find((v) => v.id === id) ?? null;
  },
  async create(payload) {
    await sleep();
    const now = new Date().toISOString();
    const v = {
      id: uid("v"),
      address: null,
      map_url: null,
      hourly_price: null,
      currency: "KGS",
      notes: null,
      created_at: now,
      updated_at: now,
      ...payload,
    } as Venue;
    db.venues.push(v);
    return v;
  },
  async update(id, payload) {
    await sleep();
    const v = db.venues.find((x) => x.id === id)!;
    Object.assign(v, payload);
    return v;
  },
  async remove(id) {
    await sleep();
    db.venues = db.venues.filter((v) => v.id !== id);
  },
};
