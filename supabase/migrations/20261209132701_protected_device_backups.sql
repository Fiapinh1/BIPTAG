-- Additive, independent from legacy sync tables: old clients cannot replace/delete backups.
create table public.biptag_backups (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  device_name text not null check (length(device_name) between 1 and 80),
  source_id text not null check (length(source_id) between 1 and 200),
  scope text not null check (scope in ('audit','workspace','legacy')),
  farm_name text not null check (length(farm_name) between 1 and 500),
  record_count integer not null check (record_count >= 0),
  content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  payload_hash text not null check (payload_hash ~ '^[a-f0-9]{64}$'),
  encoding text not null check (encoding in ('gzip','json')),
  payload text not null check (octet_length(payload) <= 30000000),
  client_created_at timestamptz not null,
  received_at timestamptz not null default now(),
  check (encode(extensions.digest(decode(payload,'base64'),'sha256'),'hex') = payload_hash)
);
create index biptag_backups_owner_versions on public.biptag_backups(user_id,source_id,device_id,received_at desc,id desc);
create index biptag_backups_owner_recent on public.biptag_backups(user_id,received_at desc,id desc);
alter table public.biptag_backups enable row level security;
revoke all on public.biptag_backups from public, anon, authenticated;
grant select, insert on public.biptag_backups to authenticated;
grant all on public.biptag_backups to service_role;
create policy backups_read_own on public.biptag_backups for select to authenticated using ((select auth.uid()) = user_id);
create policy backups_append_own on public.biptag_backups for insert to authenticated with check ((select auth.uid()) = user_id);

create view public.biptag_backup_catalog with (security_invoker=true) as
  select distinct on (user_id,source_id,device_id)
    id,user_id,source_id,scope,farm_name,record_count,device_id,device_name,received_at,content_hash
  from public.biptag_backups
  order by user_id,source_id,device_id,received_at desc,id desc;
revoke all on public.biptag_backup_catalog from public,anon,authenticated;
grant select on public.biptag_backup_catalog to authenticated,service_role;

create function public.biptag_store_backup(p_snapshot jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := auth.uid();
  existing public.biptag_backups;
begin
  if uid is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_snapshot->>'scope' not in ('audit','workspace') then raise exception 'Invalid scope'; end if;
  insert into public.biptag_backups(id,user_id,device_id,device_name,source_id,scope,farm_name,record_count,
    content_hash,payload_hash,encoding,payload,client_created_at)
  values ((p_snapshot->>'id')::uuid,uid,(p_snapshot->>'device_id')::uuid,p_snapshot->>'device_name',p_snapshot->>'source_id',
    p_snapshot->>'scope',p_snapshot->>'farm_name',(p_snapshot->>'record_count')::integer,p_snapshot->>'content_hash',
    p_snapshot->>'payload_hash',p_snapshot->>'encoding',p_snapshot->>'payload',(p_snapshot->>'client_created_at')::timestamptz)
  on conflict (id) do nothing;
  select * into existing from public.biptag_backups where id=(p_snapshot->>'id')::uuid and user_id=uid;
  if existing.id is null or existing.content_hash <> p_snapshot->>'content_hash'
    or existing.payload_hash <> p_snapshot->>'payload_hash' or existing.source_id <> p_snapshot->>'source_id'
    or existing.device_id <> (p_snapshot->>'device_id')::uuid or existing.scope <> p_snapshot->>'scope'
    or existing.encoding <> p_snapshot->>'encoding' then
    raise exception 'Snapshot is immutable' using errcode='23505';
  end if;
  return jsonb_build_object('id',existing.id,'user_id',existing.user_id,'content_hash',existing.content_hash,
    'payload_hash',existing.payload_hash,'received_at',existing.received_at);
end; $$;
revoke all on function public.biptag_store_backup(jsonb) from public,anon;
grant execute on function public.biptag_store_backup(jsonb) to authenticated;

-- Preserve all existing server audits as independent immutable recovery versions.
-- This reads the six legacy tables in one database statement, without API row limits.
with archives as (
  select a.id,a.user_id,a.farm_name,coalesce(a.updated_at,a.created_at,now()) as updated_at,
    (select count(*)::integer from public.audit_records r where r.audit_id=a.id and r.user_id=a.user_id) as records,
    jsonb_build_object('format','biptag-backup','version',1,'scope','legacy','data',jsonb_build_object(
      'audit',to_jsonb(a),
      'tagAssignments',coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from public.tag_assignments r where r.audit_id=a.id and r.user_id=a.user_id),'[]'::jsonb),
      'effectiveTagAssignments',coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from public.effective_tag_assignments r where r.audit_id=a.id and r.user_id=a.user_id),'[]'::jsonb),
      'auditRecords',coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from public.audit_records r where r.audit_id=a.id and r.user_id=a.user_id),'[]'::jsonb),
      'importIssues',coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from public.import_issues r where r.audit_id=a.id and r.user_id=a.user_id),'[]'::jsonb),
      'knownIssues',coalesce((select jsonb_agg(to_jsonb(r) order by r.id) from public.known_issues r where r.audit_id=a.id and r.user_id=a.user_id),'[]'::jsonb)
    ))::text as document
  from public.audits a
)
insert into public.biptag_backups(id,user_id,device_id,device_name,source_id,scope,farm_name,record_count,
  content_hash,payload_hash,encoding,payload,client_created_at)
select gen_random_uuid(),user_id,'00000000-0000-4000-8000-000000000001'::uuid,'Arquivo anterior',id,'legacy',farm_name,records,
  encode(extensions.digest(convert_to(document,'UTF8'),'sha256'),'hex'),
  encode(extensions.digest(convert_to(document,'UTF8'),'sha256'),'hex'),'json',encode(convert_to(document,'UTF8'),'base64'),updated_at
from archives;
notify pgrst, 'reload schema';
