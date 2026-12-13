-- Live (Supabase) mode catches up with the in-browser mock (src/mock/), which the demo runs on:
-- 1. A quest the planner closes (queue back to normal, a better destination) is closed_expired with the planner's
--    reason, as the mock records it (src/mock/simulation.ts), not closed_by_ops. host_close_quest is the host's own
--    close; ops_close_quest stays the ops action.
-- 2. Every snapshot's offers carry `ended`, why a card ended before its own timer (stored since 0025, never sent).
-- 3. sim_moves returns arrivals per crowd quest (fans with the app plus the simulated crowd), the same count the
--    /ops impact card shows, so queue minutes saved is credited per arrival (src/engine/distill.ts). Partner
--    campaigns are not crowd moves.
-- The simulated crowd following quests from any bar is the /admin feed's change (src/backend/supabase.ts):
-- sim_feed already takes progress for any approved quest.

create function host_close_quest(p_passcode text, p_quest_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  perform close_quest(p_quest_id, 'closed_expired', coalesce(nullif(p_reason, ''), 'closed by the planner'));
end $$;

-- from 0002, plus ended
create or replace function offer_json(o quest_offers) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'offer_id', o.offer_id, 'quest_id', o.quest_id, 'band_id', o.band_id, 'state', o.state,
    'shown_at', ms(o.shown_at), 'accepted_at', ms(o.accepted_at), 'completed_at', ms(o.completed_at),
    'deadline_at', ms(o.deadline_at), 'expires_at', ms(o.expires_at), 'ended', o.ended)
$$;

-- from 0018: per crowd quest, counting the simulated crowd, instead of completed offers per route
create or replace function sim_moves(p_passcode text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform ops_check(p_passcode);
  return (select coalesce(jsonb_agg(m order by m.quest_id), '[]') from (
            select q.quest_id, q.from_entity, q.to_entity, (q.completed + q.sim_completed)::int as completed
              from quests q
             where q.campaign_id is null and q.completed + q.sim_completed > 0) m);
end $$;

revoke execute on function host_close_quest(text, uuid, text), offer_json(quest_offers), sim_moves(text) from public, anon, authenticated;
-- the host runs on the server or in an /ops tab (?host=browser), both with the public key and the ops passcode
grant execute on function host_close_quest(text, uuid, text), sim_moves(text) to anon, authenticated;
