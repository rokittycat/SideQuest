-- The planner closes a quest with closed_expired and its own reason (0028, src/engine/v2/adapter.ts), but
-- target_ended (0025) read "queue back to normal" and "better destination found" only under closed_by_ops, so a fan
-- whose quest ended because the queue cleared read "time ran out" (window). Those two reasons now count under
-- either status, as in endedReason (src/lib/targeting.ts). Copied from 0025; only that changes.

create or replace function target_ended(q quests) returns text
language sql stable set search_path = public as $$
  select case
    when q.status in ('closed_expired', 'closed_by_ops') and q.closed_reason = 'queue back to normal' then 'cleared'
    when q.status in ('closed_expired', 'closed_by_ops') and q.closed_reason = 'better destination found' then 'replaced'
    when q.status = 'closed_expired' then case when q.campaign_id is not null and q.closed_reason = 'paused' then 'partner' else 'window' end
    when q.status = 'closed_full' then case when q.closed_reason = 'cap reached' then 'filled' else 'dest_full' end
    when q.status = 'closed_by_ops' then case q.closed_reason
      when 'planned window done' then 'window'
      else case when q.campaign_id is not null and coalesce(q.closed_reason, '') not like '%ops%' then 'partner' else 'ops' end end
    -- the quest is still open: the accept was refused
    else case when q.campaign_id is null and q.accepts + q.sim_accepts >= q.cap then 'filled' else 'profile' end
  end
$$;

-- create or replace keeps the grants, but say it again: nothing in the browser calls this
revoke execute on function target_ended(quests) from public, anon, authenticated;
