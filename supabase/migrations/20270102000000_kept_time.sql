-- When the owner turns down a time request, remember the time they kept so the guest can be told.
-- It only counts while it still equals the event's time, so moving the event later needs no clean-up.
alter table public.event_invites add column kept_time timestamptz;

drop function public.get_invite_by_token(text); -- the returned columns change
create function public.get_invite_by_token(p_token text)
  returns table (
    title text, scheduled_at timestamptz, event_timezone text, location_text text, owner_display_name text,
    event_status public.event_status, rsvp_status public.rsvp_status, proposed_times timestamptz[], kept_time timestamptz
  )
  language sql stable security definer set search_path = '' as $$
  select e.title, e.scheduled_at, e.event_timezone, e.location_text, u.display_name,
         e.status, i.rsvp_status, i.proposed_times, i.kept_time
  from public.event_invites i
  join public.events e on e.id = i.event_id
  join public.users u on u.id = e.owner_id
  where i.invite_token = p_token and i.rsvp_status <> 'bench' and public.invite_link_open(e.scheduled_at)
$$;
revoke execute on function public.get_invite_by_token(text) from public;
grant execute on function public.get_invite_by_token(text) to anon, authenticated;
