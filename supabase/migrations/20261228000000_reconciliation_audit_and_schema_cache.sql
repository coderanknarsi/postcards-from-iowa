-- Phase 2 Additive Reconciliation Migration:
-- 1. Fixes `public.audit_seasonal_collection_change()` column mismatch against `public.admin_audit_log`
--    (`entity_type`, `entity_id`, `summary`, `meta` instead of non-existent `target_table` / `details`).
-- 2. Ensures explicit, idempotent table/RPC grants on newly added tables & functions in case custom
--    default privileges omitted `anon`/`authenticated` grants under RLS.
-- 3. Refreshes PostgREST schema cache (`NOTIFY pgrst, 'reload schema'`).

create or replace function public.audit_seasonal_collection_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := coalesce(new.id, old.id);
  v_status text := coalesce(new.status, old.status);
  v_year int := coalesce(new.year, old.year);
begin
  if auth.uid() is not null and public.is_admin() then
    insert into public.admin_audit_log (
      actor_id,
      actor_email,
      action,
      entity_type,
      entity_id,
      summary,
      meta
    ) values (
      auth.uid(),
      '',
      left(lower(tg_op) || '_seasonal_collection', 80),
      'seasonal_collections',
      left(coalesce(v_id, ''), 120),
      left(format('%s seasonal collection %s (%s)', initcap(lower(tg_op)), coalesce(v_id, ''), coalesce(v_status, '')), 300),
      jsonb_build_object(
        'status', v_status,
        'year', v_year,
        'starts_on', coalesce(new.starts_on, old.starts_on),
        'ends_on', coalesce(new.ends_on, old.ends_on),
        'postcard_count', case when new.postcards is not null then jsonb_array_length(new.postcards) else 0 end
      )
    );
  end if;
  return coalesce(new, old);
end;
$$;

do $$
begin
  if to_regclass('public.seasonal_collections') is not null then
    grant select on table public.seasonal_collections to anon, authenticated;
    grant insert, update, delete on table public.seasonal_collections to authenticated;
  end if;

  if to_regclass('public.player_notification_prefs') is not null then
    grant select, insert, update, delete on table public.player_notification_prefs to authenticated;
  end if;

  if to_regclass('public.player_meta_reward_claims') is not null then
    grant select on table public.player_meta_reward_claims to authenticated;
  end if;

  if to_regclass('public.photo_reward_claims') is not null then
    grant select on table public.photo_reward_claims to authenticated;
  end if;

  if to_regclass('public.sponsorship_contracts') is not null then
    revoke all on table public.sponsorship_contracts from public, anon;
    grant select, insert, update, delete on table public.sponsorship_contracts to authenticated;
  end if;

  if to_regclass('public.sponsorship_inventory_settings') is not null then
    revoke all on table public.sponsorship_inventory_settings from public, anon;
    grant select, insert, update, delete on table public.sponsorship_inventory_settings to authenticated;
  end if;
end $$;

notify pgrst, 'reload schema';
