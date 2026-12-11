import { supabase } from "@/lib/supabase";
import { qrExtension } from "@/lib/qrImage";

/** The signed-in admin's payment QR, sent with the reminder «С QR». */
export interface PaymentQr {
  url: string;
  updated_at: string;
}

const BUCKET = "payment-qr";

async function myId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("Войдите заново");
  return id;
}

/** RLS shows each admin only their own row. */
async function myRow() {
  const { data, error } = await supabase
    .from("admin_payment_qr")
    .select("bucket, path, updated_at")
    .maybeSingle();
  if (error) throw error;
  return data;
}

function toQr(row: { bucket: string; path: string; updated_at: string }): PaymentQr {
  const { publicUrl } = supabase.storage.from(row.bucket).getPublicUrl(row.path).data;
  return { url: publicUrl, updated_at: row.updated_at };
}

export const paymentQrService = {
  async getMine(): Promise<PaymentQr | null> {
    const row = await myRow();
    return row ? toQr(row) : null;
  },

  /** Uploads a new file (unique name, so Telegram never gets a cached old one) and drops the old file. */
  async upload(image: Blob): Promise<PaymentQr> {
    const userId = await myId();
    const prev = await myRow();
    const path = `${userId}/${Date.now()}.${qrExtension(image.type)}`;
    const { error: upErr } = await supabase.storage
      .from(BUCKET)
      .upload(path, image, { contentType: image.type, upsert: false });
    if (upErr) throw new Error(upErr.message || "Не удалось загрузить картинку");
    const row = { user_id: userId, bucket: BUCKET, path, updated_at: new Date().toISOString() };
    const { error } = await supabase.from("admin_payment_qr").upsert(row);
    if (error) {
      await supabase.storage.from(BUCKET).remove([path]);
      throw error;
    }
    if (prev && prev.bucket === BUCKET && prev.path !== path) {
      await supabase.storage.from(BUCKET).remove([prev.path]);
    }
    return toQr(row);
  },

  async remove(): Promise<void> {
    const userId = await myId();
    const prev = await myRow();
    const { error } = await supabase.from("admin_payment_qr").delete().eq("user_id", userId);
    if (error) throw error;
    if (prev && prev.bucket === BUCKET) await supabase.storage.from(BUCKET).remove([prev.path]);
  },
};
