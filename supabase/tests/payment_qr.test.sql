-- Tests for 20261215000000_admin_payment_qr.sql
\set QUIET on
begin;
create or replace function pg_temp.expect_error(q text, code text) returns void language plpgsql as $$
begin
  execute q;
  raise exception 'expected error % but query succeeded: %', code, q;
exception when others then
  if sqlerrm !~ code then
    raise exception 'expected error %, got "%" for: %', code, sqlerrm, q;
  end if;
end $$;

insert into auth.users (id, email) values
  ('a1000000-0000-0000-0000-000000000001', 'one@example.test'),
  ('a1000000-0000-0000-0000-000000000002', 'two@example.test');
-- Legacy QR bound by hand (as on prod): another bucket is allowed for the service role.
insert into storage.buckets (id, name, public) values ('Image', 'Image', true);
insert into admin_payment_qr (user_id, bucket, path)
  values ('a1000000-0000-0000-0000-000000000001', 'Image', 'old.jpeg');

\echo '  payment qr: bucket is public, jpeg/png, 5 MB'
do $$ begin
  assert (select public and file_size_limit = 5242880 and allowed_mime_types = array['image/jpeg', 'image/png']
    from storage.buckets where id = 'payment-qr'), 'bucket settings';
end $$;

\echo '  payment qr: an admin sees and replaces only their own row'
set role authenticated;
set request.jwt.claim.sub = 'a1000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select count(*) from admin_payment_qr) = 0, 'other admin row hidden';
  insert into admin_payment_qr (user_id, path) values ('a1000000-0000-0000-0000-000000000002', 'a1000000-0000-0000-0000-000000000002/1.png');
  assert (select count(*) from admin_payment_qr) = 1;
  update admin_payment_qr set path = 'a1000000-0000-0000-0000-000000000002/2.jpg', updated_at = now();
  delete from admin_payment_qr where user_id = 'a1000000-0000-0000-0000-000000000001'; -- not visible: no-op
end $$;
select pg_temp.expect_error($q$insert into admin_payment_qr (user_id, path)
  values ('a1000000-0000-0000-0000-000000000001', 'a1000000-0000-0000-0000-000000000001/x.png')$q$, 'row-level security');
select pg_temp.expect_error($q$update admin_payment_qr set path = 'a1000000-0000-0000-0000-000000000001/x.png'$q$, 'row-level security');
select pg_temp.expect_error($q$update admin_payment_qr set bucket = 'Image'$q$, 'row-level security');

\echo '  payment qr: files only in the own folder of payment-qr'
insert into storage.objects (bucket_id, name) values ('payment-qr', 'a1000000-0000-0000-0000-000000000002/2.jpg');
select pg_temp.expect_error($q$insert into storage.objects (bucket_id, name)
  values ('payment-qr', 'a1000000-0000-0000-0000-000000000001/evil.jpg')$q$, 'row-level security');
select pg_temp.expect_error($q$insert into storage.objects (bucket_id, name)
  values ('Image', 'a1000000-0000-0000-0000-000000000002/x.jpg')$q$, 'row-level security');
select pg_temp.expect_error($q$insert into storage.objects (bucket_id, name)
  values ('payment-qr', 'loose.jpg')$q$, 'row-level security');

\echo '  payment qr: the legacy row of the first admin survives and can be moved to own folder'
set request.jwt.claim.sub = 'a1000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select bucket = 'Image' and path = 'old.jpeg' from admin_payment_qr), 'legacy row visible to its admin';
  update admin_payment_qr set bucket = 'payment-qr', path = 'a1000000-0000-0000-0000-000000000001/3.png';
  assert (select bucket from admin_payment_qr) = 'payment-qr';
end $$;
reset role;

\echo '  payment qr: anon has no access'
set role anon;
select pg_temp.expect_error('select * from admin_payment_qr', 'permission denied');
reset role;

\echo '  payment qr: deleting the account removes its row'
delete from auth.users where id = 'a1000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select count(*) from admin_payment_qr) = 1, 'cascade';
end $$;
rollback;
