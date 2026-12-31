-- Two-way task sync (newest edit wins, deletes are final) and invite links that expire.

-- ─── Tasks: edit time + delete marker ───
alter table public.tasks
  add column updated_at timestamptz not null default now(),
  add column deleted_at timestamptz; -- set = deleted; the emptied row stays so other devices learn about it
update public.tasks set updated_at = created_at;

create function public.tasks_sync_rules() returns trigger
  language plpgsql set search_path = '' as $$
begin
  -- A phone with a fast clock must not block everyone else's later edits.
  new.updated_at := least(new.updated_at, now());
  if tg_op = 'UPDATE' then
    if old.deleted_at is not null then
      return null; -- deleted stays deleted
    end if;
    if new.deleted_at is null and new.updated_at < old.updated_at then
      return null; -- an older offline edit arriving late
    end if;
  end if;
  if new.deleted_at is not null then
    new.title := 'Deleted task';
    new.notes := null;
    delete from public.task_attempt_logs where task_id = new.id;
  end if;
  return new;
end $$;
create trigger tasks_sync_rules before insert or update on public.tasks
  for each row execute function public.tasks_sync_rules();

-- ─── Invite links stop working 24 h after the event starts (events have no end time) ───
create function public.invite_link_open(p_scheduled_at timestamptz) returns boolean
  language sql stable set search_path = '' as $$
  select p_scheduled_at > now() - interval '24 hours'
$$;

create or replace function public.get_invite_by_token(p_token text)
  returns table (
    title text, scheduled_at timestamptz, event_timezone text, location_text text, owner_display_name text,
    event_status public.event_status, rsvp_status public.rsvp_status, proposed_times timestamptz[]
  )
  language sql stable security definer set search_path = '' as $$
  select e.title, e.scheduled_at, e.event_timezone, e.location_text, u.display_name,
         e.status, i.rsvp_status, i.proposed_times
  from public.event_invites i
  join public.events e on e.id = i.event_id
  join public.users u on u.id = e.owner_id
  where i.invite_token = p_token and i.rsvp_status <> 'bench' and public.invite_link_open(e.scheduled_at)
$$;

create or replace function public.claim_invite(p_token text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  v_event uuid;
begin
  if auth.uid() is null then
    raise exception 'sign in required' using errcode = '42501';
  end if;
  update public.event_invites i
     set invitee_user_id = auth.uid()
    from public.events e
   where i.invite_token = p_token and e.id = i.event_id and i.rsvp_status <> 'bench'
     and (i.invitee_user_id is null or i.invitee_user_id = auth.uid())
     and e.owner_id <> auth.uid()
     and public.invite_link_open(e.scheduled_at)
  returning i.event_id into v_event;
  if v_event is null then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;
  return v_event;
end $$;

create or replace function public.respond_to_invite(p_token text, p_status public.rsvp_status, p_proposed_times timestamptz[] default '{}')
  returns public.rsvp_status
  language plpgsql security definer set search_path = '' as $$
declare
  v_invite public.event_invites;
  v_event public.events;
begin
  if p_status not in ('accepted', 'declined', 'time_change_requested') then
    raise exception 'invalid rsvp status %', p_status using errcode = '22023';
  end if;
  if (p_status = 'time_change_requested') <> (cardinality(coalesce(p_proposed_times, '{}')) between 1 and 2) then
    raise exception 'time change needs 1-2 proposed times' using errcode = '22023';
  end if;

  select * into v_invite from public.event_invites where invite_token = p_token and rsvp_status <> 'bench';
  if v_invite.id is null then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;
  select * into v_event from public.events
   where id = v_invite.event_id and status = 'active' and public.invite_link_open(scheduled_at)
     for update;
  if v_event.id is null then
    raise exception 'invite not found' using errcode = 'P0002';
  end if;

  if p_status = 'accepted' and v_invite.rsvp_status <> 'accepted' and v_event.max_spots is not null
     and (select count(*) from public.event_invites where event_id = v_event.id and rsvp_status = 'accepted') >= v_event.max_spots then
    raise exception 'event is full' using errcode = 'P0001';
  end if;

  update public.event_invites
     set rsvp_status = p_status,
         proposed_times = case when p_status = 'time_change_requested' then p_proposed_times else '{}' end,
         responded_at = now()
   where id = v_invite.id;
  return p_status;
end $$;
