-- Each admin keeps their own payment QR; the reminder «с QR» uses the sender's.
-- Files: public bucket payment-qr, each admin writes only to the folder <user id>/.
-- Existing QR in bucket Image is bound to its admin by a one-off SQL on prod
-- (the email is not stored in the repo).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-qr', 'payment-qr', true, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists payment_qr_own_select on storage.objects;
drop policy if exists payment_qr_own_insert on storage.objects;
drop policy if exists payment_qr_own_update on storage.objects;
drop policy if exists payment_qr_own_delete on storage.objects;

create policy payment_qr_own_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);
create policy payment_qr_own_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);
create policy payment_qr_own_update on storage.objects for update to authenticated
  using (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);
create policy payment_qr_own_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-qr' and (storage.foldername(name))[1] = auth.uid()::text);

create table if not exists public.admin_payment_qr (
  user_id uuid primary key references auth.users (id) on delete cascade,
  bucket text not null default 'payment-qr',
  path text not null check (path <> ''),
  updated_at timestamptz not null default now()
);

alter table public.admin_payment_qr enable row level security;
revoke all on public.admin_payment_qr from anon;
grant select, insert, update, delete on public.admin_payment_qr to authenticated;

drop policy if exists admin_payment_qr_own on public.admin_payment_qr;
-- An admin sees and changes only their own row; new files only in their own folder.
create policy admin_payment_qr_own on public.admin_payment_qr for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and bucket = 'payment-qr'
    and split_part(path, '/', 1) = auth.uid()::text
  );
