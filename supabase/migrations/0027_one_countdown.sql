-- One countdown per quest (docs/targeting.md, "How long a card lasts").
--
-- A crowd quest's card used to last the quest's walking window (window_min, e.g. 4 min) while /led and /ops count
-- down the quest itself (e.g. 10 min): two numbers for the same quest on the phone and the screens. A crowd quest's
-- card now lasts exactly as long as the quest. Partner campaigns keep their own window.

create function target_offer_lasts() returns trigger
language plpgsql set search_path = public as $$
declare v_ends timestamptz;
begin
  select q.expires_at into v_ends from quests q where q.quest_id = new.quest_id and q.campaign_id is null;
  if v_ends is not null then new.expires_at := v_ends; end if;
  return new;
end $$;

-- every insert path (target_decide, the tap, partner_offer): runs before the row is written
create trigger target_offer_lasts before insert on quest_offers
  for each row execute function target_offer_lasts();

-- an unanswered crowd card now runs out together with its quest, so "time ran out" (old.expires_at <= now()) no longer
-- means the card timed out on its own: it still gets the quest's reason ('window' when the quest's time ended).
-- A partner card that ran out on its own window keeps no reason, as before.
create or replace function target_offer_ended() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.state = 'expired' and old.state = 'shown' and new.ended is null then
    new.ended := (select target_ended(q) from quests q where q.quest_id = new.quest_id
                     and (old.expires_at > now() or old.expires_at >= q.expires_at));
  end if;
  return new;
end $$;

-- An approved crowd quest ends on a whole second. Countdowns round up and the screens tick on whole seconds, so with
-- the end on a whole second the phone, /led and /ops change at the same moment and show the same number.
create function target_whole_second() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.campaign_id is null and new.status = 'approved' and new.expires_at is not null
     and new.expires_at <> date_trunc('second', new.expires_at) then
    new.expires_at := date_trunc('second', new.expires_at) + interval '1 second';
  end if;
  return new;
end $$;

create trigger target_whole_second before insert or update of status, expires_at on quests
  for each row execute function target_whole_second();

-- New functions are executable by everyone by default: revoke, then grant only what the browser calls (nothing here).
revoke execute on function target_offer_lasts(), target_whole_second() from public, anon, authenticated;
