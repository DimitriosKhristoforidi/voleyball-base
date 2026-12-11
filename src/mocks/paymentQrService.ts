import type * as Real from "../services/paymentQrService";
import { sleep } from "./data";

export type PaymentQr = Real.PaymentQr;

/** Demo QR (an SVG drawn in place) so the reminder preview shows a picture. */
const DEMO_URL =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 29 29" shape-rendering="crispEdges"><rect width="29" height="29" fill="#fff"/><path d="M2 2h7v7H2zM20 2h7v7h-7zM2 20h7v7H2z" fill="none" stroke="#000" stroke-width="1"/><path d="M4 4h3v3H4zM22 4h3v3h-3zM4 22h3v3H4zM11 3h2v2h-2zM14 6h2v2h-2zM11 11h3v2h-3zM16 12h2v4h-2zM20 11h3v2h-3zM12 16h2v3h-2zM19 18h4v2h-4zM23 22h2v3h-2zM15 22h3v2h-3zM11 24h2v2h-2zM24 15h2v2h-2z"/></svg>`,
  );

let mine: PaymentQr | null = { url: DEMO_URL, updated_at: new Date().toISOString() };

export const paymentQrService: typeof Real.paymentQrService = {
  async getMine() {
    await sleep(200);
    return mine;
  },
  async upload(image) {
    await sleep(500);
    mine = { url: URL.createObjectURL(image), updated_at: new Date().toISOString() };
    return mine;
  },
  async remove() {
    await sleep(300);
    mine = null;
  },
};
