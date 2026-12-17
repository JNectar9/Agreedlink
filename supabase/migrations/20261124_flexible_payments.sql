-- AgreedLink migration 20261124: flexible payments — financial terms at creation,
-- balance checkout, negotiated settlements, and disputes.
-- NEW, written 17 Dec 2026. Run AFTER 20261123, in filename order.
-- Nothing here is applied to any database by this file; Jacob runs it himself in the
-- Supabase SQL Editor, on a FRESH TEST project first, then live (see the paste order in the report).
--
-- The decision behind this migration (17 Dec 2026): AgreedLink provides the
-- structure; the parties make the decisions. Cancellation, refunds and balance
-- payments are part of the agreement's financial terms from the start, so a
-- disagreement refers back to what was originally agreed — never from zero.
--
-- What it changes:
--   public.agreement_balance_payments  NEW table: one paid balance per agreement
--     (agreement_id unique), exactly like agreement_deposits. History-protected.
--   public.agreement_settlements      NEW table: the cancellation/settlement
--     thread. One row per request or proposal. kind is 'request' (a customer
--     asking to cancel, no figure yet) or 'proposal' (a refund figure with the
--     work and expenses behind it). status is 'open', 'accepted', 'rejected',
--     'superseded' or 'disputed'. Only one row is 'open' at a time per
--     agreement (partial unique index); a disputed proposal stays as evidence
--     and is never overwritten. Money moves only after the other side accepts
--     the same figure.
--   public.agreement_disputes         NEW table: one open dispute per agreement
--     (partial unique index). Both sides' positions are recorded; the agreement
--     is flagged disputed; no automatic decision is ever made. A dispute is
--     resolved when a settlement is accepted, or when the owner records a
--     resolution that moves no money.
--   public.proof_otp_codes
--     - new column: settlement_id uuid (nullable, FK to agreement_settlements),
--       so a settlement-acceptance code is bound to one proposal.
--     - purpose check widens to ('agreement_approval', 'change_approval',
--       'settlement_approval').
--   public.proof_records
--     - event_type check widens with seven new events: 'balance_paid',
--       'settlement_proposed', 'settlement_agreed', 'settlement_rejected',
--       'cancellation_requested', 'dispute_raised', 'dispute_resolved'.
--   public.paystack_transactions
--     - plan check widens with 'balance'.
--   public.request_settlement_refund(uuid, bigint, text)  NEW: records a refund
--     for the AGREED figure (not the full deposit) in agreement_deposit_refunds,
--     once per agreement. The server calls Paystack next, with the partial amount.
--   public.cancel_agreement(uuid)  REDEFINED, now returns jsonb
--     {cancelled, refund_requested, work_started}: the automatic full refund
--     stays ONLY when no work has started (no progress update above 0% and no
--     revision used). Once work has started, the agreement is cancelled and no
--     refund is requested — the refund is negotiated as a settlement instead.
--     The customer link is left working on the settlement path, so the customer
--     can still open it to accept or counter; on the automatic-refund path the
--     link is revoked exactly as before. Decline-before-approval is untouched:
--     customer_decide_agreement still refunds automatically on decline.
--   public.paystack_create_transaction(...)  REDEFINED (same signature):
--     - 'deposit' now uses the deposit percent from the agreed terms
--       (versioned terms JSON, what the client approved), round-half-up, so the
--       two parts always add back to the total. Default 50% for older terms.
--     - 'balance' NEW plan: total minus deposit paid, in the agreement's own
--       currency. Requires the deposit paid first (unless the deposit percent
--       is 0), no balance payment yet, no balance checkout in progress, status
--       approved/completed, and the balance actually due under the agreed
--       trigger (on completion: completed; on delivery: delivery date reached;
--       on a set date: that date reached).
--   public.paystack_activate(...)  REDEFINED (same signature): 'balance' records
--     the balance payment, an agreement event and an owner notification, and
--     returns 'balance_recorded'. A repeated call for the same reference changes
--     nothing, exactly like deposits.
--   public.request_cancellation(text, text, text)  NEW (service_role): the
--     customer asks to cancel from the link. Inserts a settlement 'request' row
--     plus a customer message, an event and an owner notification.
--   public.decline_cancellation_request(uuid)  NEW (owner): declines a request;
--     the agreement continues.
--   public.propose_settlement(uuid, bigint, bigint, bigint, text, text)  NEW
--     (owner) and public.propose_settlement_customer(text, bigint, bigint,
--     bigint, text, text)  NEW (service_role, via the link): propose a refund
--     figure with the work and expenses behind it. The open proposal or request
--     is replaced; a disputed proposal stays as evidence. Requires the agreement
--     cancelled, or an open cancellation request; a deposit paid; the refund
--     between 0 and the deposit paid; no refund already requested.
--   public.accept_settlement(uuid, text)  NEW (owner) and
--     public.accept_settlement_customer(text, uuid, text, text)  NEW
--     (service_role, via the link): accept the other side's proposal. The
--     refund is recorded FIRST, atomically with the acceptance: if it cannot be
--     recorded, nothing is accepted and no money moves. The agreement becomes
--     cancelled, any open dispute is resolved as settled, and the server calls
--     Paystack next.
--   public.reject_settlement(uuid, text)  NEW (owner) and
--     public.reject_settlement_customer(text, uuid, text)  NEW (service_role):
--     reject the other side's proposal. Nothing moves.
--   public.raise_dispute(uuid, text, text, text)  NEW (owner) and
--     public.raise_dispute_customer(text, text, text, text)  NEW (service_role):
--     raise a dispute with a reason and a statement in the raiser's own words.
--     The open proposal is frozen as 'disputed'; the record is preserved.
--   public.resolve_dispute(uuid, text)  NEW (owner): record a resolution that
--     moves no money. A resolution that moves money goes through an accepted
--     settlement instead, so both sides approve the figure first.
--   public.customer_get(text) / public.portal_agreement(uuid)  REDEFINED (same
--     signatures, all previous keys kept): gains 'balance_payment' (the paid
--     balance row or null), 'settlement' (the latest settlement row or null)
--     and 'dispute' (the latest dispute row or null).
--
-- Guards / triggers / constraints touched:
--   - proof_records event_type CHECK (dropped + re-added with the wider list,
--     via the DO block below so it works whatever Postgres named it).
--   - proof_otp_codes purpose CHECK (same pattern) + new settlement_id column.
--   - paystack_transactions plan CHECK (same pattern as 20261110).
--   - agreement_balance_payments_guard / agreement_settlements_guard /
--     agreement_disputes_guard triggers (NEW): history protection — money,
--     references and the agreement can never be rewritten; a settlement or
--     dispute row can only move through its own lifecycle.
--   - No existing trigger, RLS policy or function outside this list is touched.
--   - Nothing deletes or rewrites existing data. Older agreements keep working:
--     terms without the new financial fields read as the defaults (50% deposit,
--     balance due on completion, fair settlement).
--
-- Money rules:
--   - The deposit is deposit_percent of the current total, round-half-up, in the
--     agreement's own currency, computed server-side in the database — never
--     from the browser. The two parts always add back to the total.
--   - The balance is the current total minus the deposit paid (and minus any
--     balance already paid). A balance payment goes straight to the freelancer's
--     bank through their Paystack subaccount, exactly like a deposit; AgreedLink
--     keeps 0% and records no affiliate commission for it.
--   - A settlement refund goes back to the SAME card the deposit was paid with,
--     via Paystack's refund API with the agreed amount (a partial refund).
--     Paystack decides when the money lands back; AgreedLink never promises a
--     landing time. 'refunded' means Paystack accepted the refund.
--   - A refund can only be requested once per agreement, ever, and never for
--     more than the deposit paid. No refund moves until both sides have
--     approved the same figure.
--   - Paystack only refunds a transaction made within the last year.
--
-- Rollback: drop the three new tables and the new functions, restore the
--   20261115 cancel_agreement and the 20261110 paystack_create_transaction /
--   paystack_activate / customer_get / portal_agreement, and narrow the three
--   checks back. Rows already recorded stay recorded (append-only by design).
--   Do NOT run a rollback on live after real payments exist.

-- ------------------------------------------------------------ proof ledger: new event types
-- The constraint name below is the default name Postgres gives the inline check
-- in 20261122; the DO block first drops it under whatever name it actually has.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.proof_records'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%deposit_paid%' and pg_get_constraintdef(oid) like '%event_type%'
  loop
    execute 'alter table public.proof_records drop constraint ' || quote_ident(c.conname);
  end loop;
end $$;
alter table public.proof_records drop constraint if exists proof_records_event_type_check;
alter table public.proof_records
  add constraint proof_records_event_type_check check (event_type in (
    'created', 'approved', 'change_proposed', 'change_approved', 'change_rejected',
    'declined', 'deposit_paid', 'deposit_refunded', 'completed', 'cancelled',
    'balance_paid', 'settlement_proposed', 'settlement_agreed', 'settlement_rejected',
    'cancellation_requested', 'dispute_raised', 'dispute_resolved'
  ));

do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.proof_otp_codes'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%agreement_approval%' and pg_get_constraintdef(oid) like '%purpose%'
  loop
    execute 'alter table public.proof_otp_codes drop constraint ' || quote_ident(c.conname);
  end loop;
end $$;
alter table public.proof_otp_codes drop constraint if exists proof_otp_codes_purpose_check;
alter table public.proof_otp_codes
  add constraint proof_otp_codes_purpose_check
  check (purpose in ('agreement_approval', 'change_approval', 'settlement_approval'));

-- ------------------------------------------------------------ balance payments: one paid balance per agreement
create table if not exists public.agreement_balance_payments (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null unique references public.agreements (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  reference text not null unique,
  paystack_id text,
  channel text,
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists agreement_balance_payments_owner_idx on public.agreement_balance_payments (owner_id, paid_at desc);

alter table public.agreement_balance_payments enable row level security;
revoke all on public.agreement_balance_payments from anon, authenticated;
grant select on public.agreement_balance_payments to authenticated;
drop policy if exists agreement_balance_payments_select_owner on public.agreement_balance_payments;
create policy agreement_balance_payments_select_owner on public.agreement_balance_payments for select to authenticated
  using (owner_id = auth.uid());

-- A paid balance is history: it can never be updated or deleted.
create or replace function public.agreement_balance_payments_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'history_protected';
end $$;
drop trigger if exists agreement_balance_payments_guard on public.agreement_balance_payments;
create trigger agreement_balance_payments_guard before update or delete on public.agreement_balance_payments
  for each row execute function public.agreement_balance_payments_guard();

-- ------------------------------------------------------------ settlements: the cancellation thread
create table if not exists public.agreement_settlements (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null references public.agreements (id) on delete cascade,
  kind text not null check (kind in ('request', 'proposal')),
  proposed_by text not null check (proposed_by in ('creator', 'customer')),
  proposed_by_name text not null check (char_length(proposed_by_name) between 1 and 120),
  refund_minor bigint check (refund_minor is null or refund_minor >= 0),
  work_completed_minor bigint not null default 0 check (work_completed_minor >= 0),
  expenses_minor bigint not null default 0 check (expenses_minor >= 0),
  message text not null default '' check (char_length(message) <= 2000),
  status text not null default 'open'
    check (status in ('open', 'accepted', 'rejected', 'superseded', 'disputed')),
  decided_at timestamptz,
  decided_by text check (decided_by is null or decided_by in ('creator', 'customer')),
  decided_by_name text,
  created_at timestamptz not null default now(),
  check ((kind = 'request' and refund_minor is null) or (kind = 'proposal' and refund_minor is not null))
);
create index if not exists agreement_settlements_agreement_idx on public.agreement_settlements (agreement_id, created_at desc);
-- Only one open row at a time: a new proposal replaces the open one, and a
-- disputed proposal stays frozen as evidence without blocking the thread.
create unique index if not exists agreement_settlements_one_open on public.agreement_settlements (agreement_id)
  where status = 'open';

alter table public.agreement_settlements enable row level security;
revoke all on public.agreement_settlements from anon, authenticated;
grant select on public.agreement_settlements to authenticated;
drop policy if exists agreement_settlements_select_owner on public.agreement_settlements;
create policy agreement_settlements_select_owner on public.agreement_settlements for select to authenticated
  using (agreement_id in (select id from public.agreements where owner_id = auth.uid()));
-- No insert/update/delete policy: only SECURITY DEFINER functions write this table.

-- A settlement row is a record once written. An update may only move it through
-- its own lifecycle (status / decided fields); the money and the message can
-- never be rewritten after the row exists.
create or replace function public.agreement_settlements_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then raise exception 'history_protected'; end if;
  if new.id <> old.id or new.agreement_id <> old.agreement_id or new.kind <> old.kind
     or new.proposed_by <> old.proposed_by or new.proposed_by_name <> old.proposed_by_name
     or new.refund_minor is distinct from old.refund_minor
     or new.work_completed_minor <> old.work_completed_minor
     or new.expenses_minor <> old.expenses_minor or new.message <> old.message
     or new.created_at <> old.created_at then
    raise exception 'history_protected';
  end if;
  return new;
end $$;
drop trigger if exists agreement_settlements_guard on public.agreement_settlements;
create trigger agreement_settlements_guard before update or delete on public.agreement_settlements
  for each row execute function public.agreement_settlements_guard();

-- ------------------------------------------------------------ OTP codes: bind a code to one settlement
-- (after the settlements table exists: the foreign key needs the table)
alter table public.proof_otp_codes
  add column if not exists settlement_id uuid references public.agreement_settlements (id) on delete cascade;
create index if not exists proof_otp_codes_settlement on public.proof_otp_codes (settlement_id, created_at desc)
  where settlement_id is not null;

-- ------------------------------------------------------------ disputes: one open dispute per agreement
create table if not exists public.agreement_disputes (
  id uuid primary key default gen_random_uuid(),
  agreement_id uuid not null references public.agreements (id) on delete cascade,
  raised_by text not null check (raised_by in ('creator', 'customer')),
  raised_by_name text not null check (char_length(raised_by_name) between 1 and 120),
  reason text not null check (reason in ('refund_amount', 'work_completed', 'expenses', 'balance_payment', 'quality_delivery', 'other')),
  statement text not null check (char_length(statement) between 1 and 2000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution text check (resolution is null or char_length(resolution) <= 2000),
  resolution_refund_minor bigint check (resolution_refund_minor is null or resolution_refund_minor >= 0),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists agreement_disputes_agreement_idx on public.agreement_disputes (agreement_id, created_at desc);
create unique index if not exists agreement_disputes_one_open on public.agreement_disputes (agreement_id)
  where status = 'open';

alter table public.agreement_disputes enable row level security;
revoke all on public.agreement_disputes from anon, authenticated;
grant select on public.agreement_disputes to authenticated;
drop policy if exists agreement_disputes_select_owner on public.agreement_disputes;
create policy agreement_disputes_select_owner on public.agreement_disputes for select to authenticated
  using (agreement_id in (select id from public.agreements where owner_id = auth.uid()));
-- No insert/update/delete policy: only SECURITY DEFINER functions write this table.

-- A dispute is a record once written. An update may only resolve it (status /
-- resolution / resolved_at); who raised it and what they said can never change.
create or replace function public.agreement_disputes_guard() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then raise exception 'history_protected'; end if;
  if new.id <> old.id or new.agreement_id <> old.agreement_id or new.raised_by <> old.raised_by
     or new.raised_by_name <> old.raised_by_name or new.reason <> old.reason
     or new.statement <> old.statement or new.created_at <> old.created_at then
    raise exception 'history_protected';
  end if;
  return new;
end $$;
drop trigger if exists agreement_disputes_guard on public.agreement_disputes;
create trigger agreement_disputes_guard before update or delete on public.agreement_disputes
  for each row execute function public.agreement_disputes_guard();

-- ------------------------------------------------------------ request a settlement refund (agreed figure)
-- Like request_deposit_refund, but for the AGREED figure, which may be less
-- than the deposit paid. It only RECORDS the request. The server calls Paystack
-- afterwards, with the partial amount.
create or replace function public.request_settlement_refund(p_agreement uuid, p_amount_minor bigint, p_reason text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  dep public.agreement_deposits%rowtype;
  a public.agreements%rowtype;
  inserted boolean := false;
begin
  if p_amount_minor is null or p_amount_minor <= 0 then
    return jsonb_build_object('requested', false, 'status', null, 'error', 'invalid_amount');
  end if;
  select * into a from public.agreements where id = p_agreement for update;
  if not found then return jsonb_build_object('requested', false, 'status', null); end if;
  select * into dep from public.agreement_deposits where agreement_id = a.id;
  if not found then return jsonb_build_object('requested', false, 'status', null); end if;
  if p_amount_minor > dep.amount_minor then
    return jsonb_build_object('requested', false, 'status', null, 'error', 'invalid_amount');
  end if;
  insert into public.agreement_deposit_refunds
    (agreement_id, deposit_id, transaction_reference, amount_minor, currency, status)
    values (a.id, dep.id, dep.reference, p_amount_minor, dep.currency, 'pending')
    on conflict (agreement_id) do nothing
    returning true into inserted;
  if not coalesce(inserted, false) then
    return jsonb_build_object('requested', false, 'status',
      (select status from public.agreement_deposit_refunds where agreement_id = a.id));
  end if;
  perform public._event(a.id, null, a.current_version, 'deposit_refund_requested', 'system', null, 'recorded_by_app',
    'Settlement refund requested (' || coalesce(p_reason, 'settlement_agreed') || '): ' || p_amount_minor || ' ' || dep.currency || ' will be sent back to the card it was paid with.');
  perform public._notify(a.owner_id, a.id, 'deposit_refund', 'Settlement refund requested',
    'A refund of ' || p_amount_minor || ' ' || dep.currency || ' for ' || a.project_name || ' is being sent back to the client''s card.');
  return jsonb_build_object('requested', true, 'status', 'pending');
end $$;

-- ------------------------------------------------------------ cancel_agreement: refund only before work starts
-- The return type changes (void -> jsonb), so the old function must be dropped
-- first: create or replace cannot change a return type.
drop function if exists public.cancel_agreement(uuid);
create or replace function public.cancel_agreement(p_agreement uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.agreements%rowtype;
  dep public.agreement_deposits%rowtype;
  work_started boolean := false;
  refund jsonb := null;
  refund_requested boolean := false;
begin
  select * into a from public.agreements where id = p_agreement and owner_id = auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  if a.status::text not in ('draft', 'awaiting_approval', 'approved') then raise exception 'invalid_state'; end if;
  if exists (select 1 from public.change_requests where agreement_id = a.id and status in ('pending', 'clarification_requested')) then
    raise exception 'change_already_pending';
  end if;
  update public.agreements set status = 'cancelled', updated_at = now() where id = a.id;
  perform public._event(a.id, null, a.current_version, 'cancelled', 'creator', null, 'recorded_by_app', 'Agreement cancelled by creator. The customer link no longer works.');
  -- 20261124: the automatic full refund stays ONLY when no work has started.
  -- Work started means a progress update above 0% was posted, or a revision was
  -- used. Once work has started there is no automatic refund: the refund is
  -- negotiated as a settlement, and the customer link is left working so the
  -- customer can still open it to accept or counter. On the automatic-refund
  -- path the link is revoked exactly as before.
  select * into dep from public.agreement_deposits where agreement_id = a.id;
  if found then
    work_started := exists (select 1 from public.agreement_progress_updates where agreement_id = a.id and percent > 0)
      or a.revisions_used > 0;
    if not work_started then
      refund := public.request_deposit_refund(a.id, 'owner_cancelled');
      refund_requested := coalesce((refund ->> 'requested')::boolean, false);
    end if;
  end if;
  if not (found and work_started) then
    update public.share_links set revoked_at = now() where agreement_id = a.id and revoked_at is null;
  end if;
  return jsonb_build_object('cancelled', true, 'refund_requested', refund_requested, 'work_started', work_started);
end $$;

-- ------------------------------------------------------------ start a checkout: deposit percent + balance plan
-- The plan check was ('pro', 'premium', 'deposit', 'per_agreement'). Widen it
-- with 'balance', same DO-block pattern as 20261110.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.paystack_transactions'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%premium%' and pg_get_constraintdef(oid) like '%plan%'
  loop
    execute 'alter table public.paystack_transactions drop constraint ' || quote_ident(c.conname);
  end loop;
end $$;
alter table public.paystack_transactions drop constraint if exists paystack_transactions_plan_check;
alter table public.paystack_transactions
  add constraint paystack_transactions_plan_check check (plan in ('pro', 'premium', 'deposit', 'per_agreement', 'balance'));

drop function if exists public.paystack_create_transaction(uuid, text, text, uuid, integer);
create or replace function public.paystack_create_transaction(
  p_user uuid, p_plan text, p_reference text, p_agreement uuid default null, p_quantity integer default 1
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cfg public.subscription_config%rowtype;
  amt bigint;
  a public.agreements%rowtype;
  dep public.agreement_deposits%rowtype;
  vterms jsonb;
  pct integer := 50;
  trig text := 'on_completion';
  due_date date := null;
  has_deposit boolean := false;
begin
  select * into cfg from public.subscription_config where id;
  if cfg is null or not coalesce(cfg.paystack_enabled, false) then raise exception 'paystack_disabled'; end if;
  if p_plan not in ('pro', 'premium', 'deposit', 'per_agreement', 'balance') then raise exception 'invalid_plan'; end if;
  if not exists (select 1 from public.profiles where id = p_user) then raise exception 'not_found'; end if;

  if p_plan in ('deposit', 'balance') then
    if p_agreement is null then raise exception 'agreement_not_found'; end if;
    select * into a from public.agreements where id = p_agreement and owner_id = p_user;
    if not found then raise exception 'agreement_not_found'; end if;
    -- The financial terms are the versioned terms the client approved. Older
    -- agreements were written before these fields existed: they read as the
    -- defaults (50% deposit, balance due on completion).
    select terms into vterms from public.agreement_versions
      where agreement_id = a.id and version_number = a.current_version;
    pct := coalesce((vterms ->> 'deposit_percent')::integer, 50);
    trig := coalesce(vterms ->> 'balance_due_trigger', 'on_completion');
    due_date := (vterms ->> 'balance_due_date')::date;
    select * into dep from public.agreement_deposits where agreement_id = a.id;
    has_deposit := found;
  end if;

  if p_plan = 'deposit' then
    if a.status::text not in ('awaiting_approval', 'approved') then raise exception 'invalid_state'; end if;
    if has_deposit then raise exception 'deposit_already_paid'; end if;
    if pct <= 0 then raise exception 'invalid_state'; end if;
    if exists (select 1 from public.paystack_transactions
        where agreement_id = a.id and plan = 'deposit' and status = 'initiated') then
      raise exception 'deposit_pending';
    end if;
    -- 20261124: deposit_percent of the current total, round-half-up, in the
    -- agreement's own currency. The two parts always add back to the total.
    amt := (a.current_amount_minor * pct + 50) / 100;
    insert into public.paystack_transactions (user_id, plan, reference, amount_minor, currency, agreement_id, quantity)
      values (p_user, p_plan, p_reference, amt, a.currency, a.id, 1);
    return jsonb_build_object('amount_minor', amt, 'currency', a.currency, 'agreement_id', a.id);
  end if;

  if p_plan = 'balance' then
    if a.status::text not in ('approved', 'completed') then raise exception 'invalid_state'; end if;
    -- No deposit, no balance: the deposit comes first — unless the agreement
    -- has no deposit at all (deposit percent 0), when the balance is the total.
    if pct > 0 and not has_deposit then raise exception 'deposit_not_paid'; end if;
    if exists (select 1 from public.agreement_balance_payments where agreement_id = a.id) then
      raise exception 'balance_already_paid';
    end if;
    if exists (select 1 from public.paystack_transactions
        where agreement_id = a.id and plan = 'balance' and status = 'initiated') then
      raise exception 'balance_pending';
    end if;
    amt := a.current_amount_minor - coalesce(dep.amount_minor, 0);
    if amt <= 0 then raise exception 'invalid_state'; end if;
    -- The balance is only payable once it is due under the agreed trigger.
    -- The browser never decides this: the checkout is refused here when the
    -- balance is not due yet.
    if trig = 'on_completion' and a.status::text <> 'completed' then raise exception 'balance_not_due'; end if;
    if trig = 'on_delivery' and current_date < a.current_delivery_date then raise exception 'balance_not_due'; end if;
    if trig = 'on_date' and (due_date is null or current_date < due_date) then raise exception 'balance_not_due'; end if;
    insert into public.paystack_transactions (user_id, plan, reference, amount_minor, currency, agreement_id, quantity)
      values (p_user, p_plan, p_reference, amt, a.currency, a.id, 1);
    return jsonb_build_object('amount_minor', amt, 'currency', a.currency, 'agreement_id', a.id);
  end if;

  if p_plan = 'per_agreement' then
    if p_quantity is null or p_quantity < 1 or p_quantity > 5 then raise exception 'invalid_quantity'; end if;
    amt := cfg.price_per_agreement_ngn_minor * p_quantity;
    insert into public.paystack_transactions (user_id, plan, reference, amount_minor, currency, agreement_id, quantity)
      values (p_user, p_plan, p_reference, amt, 'NGN', null, p_quantity);
    return jsonb_build_object('amount_minor', amt, 'currency', 'NGN', 'quantity', p_quantity);
  end if;

  -- pro / premium: unchanged from 20261106.
  if exists (select 1 from public.manual_subscriptions
      where user_id = p_user and status = 'active' and starts_at <= now() and now() < expires_at) then
    raise exception 'manual_subscription_active';
  end if;
  if exists (select 1 from public.subscriptions s
      where s.user_id = p_user and s.source = 'paystack' and s.status in ('active', 'past_due')
        and s.plan <> p_plan and (s.current_period_end is null or s.current_period_end > now())) then
    raise exception 'active_subscription_exists';
  end if;
  amt := case p_plan when 'pro' then cfg.price_pro_ngn_minor else cfg.price_premium_ngn_minor end;
  insert into public.paystack_transactions (user_id, plan, reference, amount_minor, currency, agreement_id, quantity)
    values (p_user, p_plan, p_reference, amt, 'NGN', null, 1);
  return jsonb_build_object('amount_minor', amt, 'currency', 'NGN');
end $$;

-- ------------------------------------------------------------ activate a verified payment: balance branch
-- Same signature as 20261110. Returns 'activated', 'credits_granted',
-- 'deposit_recorded', 'balance_recorded', 'already_processed',
-- 'unknown_reference' or 'amount_mismatch'. Idempotent, as before.
create or replace function public.paystack_activate(
  p_reference text, p_amount_minor bigint, p_currency text,
  p_paystack_id text, p_channel text, p_customer_code text
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t public.paystack_transactions%rowtype;
  a public.agreements%rowtype;
  vterms jsonb;
  pct integer := 50;
begin
  select * into t from public.paystack_transactions where reference = p_reference for update;
  if not found then return 'unknown_reference'; end if;
  if t.status = 'success' then return 'already_processed'; end if;
  if t.amount_minor::bigint <> p_amount_minor then return 'amount_mismatch'; end if;
  if t.currency <> p_currency then return 'amount_mismatch'; end if;

  update public.paystack_transactions set
    status = 'success', paystack_id = nullif(p_paystack_id, ''), channel = nullif(p_channel, ''),
    customer_code = nullif(p_customer_code, ''), paid_at = now(), updated_at = now()
    where id = t.id;

  if t.plan = 'per_agreement' then
    insert into public.agreement_credit_ledger (user_id, kind, credits, reference)
      values (t.user_id, 'grant', t.quantity, t.reference)
      on conflict (reference) do nothing;
    perform public._notify(t.user_id, null, 'credits', 'Agreement credits added',
      t.quantity || ' agreement credit' || case when t.quantity = 1 then '' else 's' end || ' added to your account. Credits never expire.');
    return 'credits_granted';
  end if;

  if t.plan = 'deposit' then
    select * into a from public.agreements where id = t.agreement_id for update;
    if not found then return 'unknown_reference'; end if;
    insert into public.agreement_deposits (agreement_id, owner_id, amount_minor, currency, reference, paystack_id, channel)
      values (a.id, a.owner_id, t.amount_minor, t.currency, t.reference, nullif(p_paystack_id, ''), nullif(p_channel, ''))
      on conflict (agreement_id) do nothing;
    select terms into vterms from public.agreement_versions
      where agreement_id = a.id and version_number = a.current_version;
    pct := coalesce((vterms ->> 'deposit_percent')::integer, 50);
    perform public._event(a.id, null, a.current_version, 'deposit_paid', 'customer', null, 'recorded_by_app',
      'Deposit paid: ' || t.amount_minor || ' ' || t.currency || ' (' || pct || '% of the agreed total).');
    perform public._notify(a.owner_id, a.id, 'deposit', 'Deposit received',
      'A deposit of ' || t.amount_minor || ' ' || t.currency || ' was paid for ' || a.project_name || '.');
    return 'deposit_recorded';
  end if;

  if t.plan = 'balance' then
    select * into a from public.agreements where id = t.agreement_id for update;
    if not found then return 'unknown_reference'; end if;
    insert into public.agreement_balance_payments (agreement_id, owner_id, amount_minor, currency, reference, paystack_id, channel)
      values (a.id, a.owner_id, t.amount_minor, t.currency, t.reference, nullif(p_paystack_id, ''), nullif(p_channel, ''))
      on conflict (agreement_id) do nothing;
    perform public._event(a.id, null, a.current_version, 'balance_paid', 'customer', null, 'recorded_by_app',
      'Balance paid: ' || t.amount_minor || ' ' || t.currency || '. Paid in full.');
    perform public._notify(a.owner_id, a.id, 'balance', 'Balance received',
      'A balance of ' || t.amount_minor || ' ' || t.currency || ' was paid for ' || a.project_name || '.');
    return 'balance_recorded';
  end if;

  insert into public.subscriptions (user_id, plan, status, source, current_period_end, paystack_customer_code)
    values (t.user_id, t.plan, 'active', 'paystack', now() + interval '1 month', nullif(p_customer_code, ''))
    on conflict (user_id) do update set
      plan = excluded.plan, status = 'active', source = 'paystack',
      current_period_end = excluded.current_period_end,
      paystack_customer_code = excluded.paystack_customer_code, updated_at = now();
  return 'activated';
end $$;

-- ------------------------------------------------------------ customer asks to cancel (from the link)
-- The agreement itself is NOT cancelled here: the request opens the settlement
-- thread, and the agreement is cancelled when a settlement is agreed, or when
-- the owner cancels it. Work is expected to stop once the request is seen.
create or replace function public.request_cancellation(p_token_hash text, p_name text, p_message text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  l public.share_links%rowtype;
  a public.agreements%rowtype;
  new_id uuid;
begin
  if coalesce(btrim(p_name), '') = '' then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;
  if coalesce(btrim(p_message), '') = '' then return jsonb_build_object('ok', false, 'error', 'message_required'); end if;
  select * into l from public.share_links where token_hash = p_token_hash and revoked_at is null;
  if not found then return jsonb_build_object('ok', false, 'error', 'invalid_link'); end if;
  select * into a from public.agreements where id = l.agreement_id for update;
  if public._link_expired(l.expires_at) then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  if a.status <> 'approved' then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  if exists (select 1 from public.agreement_settlements where agreement_id = a.id and status = 'open') then
    return jsonb_build_object('ok', false, 'error', 'already_open');
  end if;
  if exists (select 1 from public.agreement_settlements where agreement_id = a.id and status = 'accepted') then
    return jsonb_build_object('ok', false, 'error', 'already_settled');
  end if;
  if exists (select 1 from public.agreement_disputes where agreement_id = a.id and status = 'open') then
    return jsonb_build_object('ok', false, 'error', 'dispute_open');
  end if;
  insert into public.agreement_settlements
    (agreement_id, kind, proposed_by, proposed_by_name, refund_minor, work_completed_minor, expenses_minor, message, status)
  values (a.id, 'request', 'customer', left(btrim(p_name), 120), null, 0, 0, left(btrim(p_message), 2000), 'open')
  returning id into new_id;
  insert into public.customer_messages (agreement_id, body, author_name)
    values (a.id, left(btrim(p_message), 2000), left(btrim(p_name), 120));
  perform public._event(a.id, null, a.current_version, 'cancellation_requested', 'customer', left(btrim(p_name), 120), 'customer_entered', p_message);
  perform public._notify(a.owner_id, a.id, 'cancellation', 'Cancellation requested', a.project_name || ': ' || left(btrim(p_message), 200));
  return jsonb_build_object('ok', true, 'settlement_id', new_id);
end $$;

-- ------------------------------------------------------------ owner declines a cancellation request
create or replace function public.decline_cancellation_request(p_settlement uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.agreement_settlements%rowtype;
  a public.agreements%rowtype;
begin
  select * into s from public.agreement_settlements where id = p_settlement for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into a from public.agreements where id = s.agreement_id and owner_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if s.kind <> 'request' or s.status <> 'open' then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  update public.agreement_settlements set status = 'rejected', decided_at = now(),
    decided_by = 'creator', decided_by_name = coalesce((select display_name from public.profiles where id = auth.uid()), 'The sender')
    where id = s.id;
  perform public._event(a.id, null, a.current_version, 'settlement_rejected', 'creator', null, 'recorded_by_app',
    'Cancellation request declined. The agreement continues.');
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------ propose a settlement figure
-- Shared rules for both sides: the agreement must be cancelled, or the customer
-- must have asked to cancel; a deposit must have been paid; the refund is
-- between 0 and the deposit paid; no refund may already be requested; nothing
-- may already be settled. The open proposal or request is replaced by the new
-- one; a disputed proposal stays frozen as evidence.
create or replace function public.propose_settlement(
  p_agreement uuid, p_refund_minor bigint, p_work_minor bigint, p_expenses_minor bigint,
  p_message text, p_name text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.agreements%rowtype;
  dep public.agreement_deposits%rowtype;
  new_id uuid;
begin
  select * into a from public.agreements where id = p_agreement and owner_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if a.status::text not in ('approved', 'cancelled') then return jsonb_build_object('ok', false, 'error', 'invalid_state'); end if;
  if coalesce(btrim(p_name), '') = '' then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;
  if coalesce(btrim(p_message), '') = '' then return jsonb_build_object('ok', false, 'error', 'message_required'); end if;
  if p_refund_minor is null or p_refund_minor < 0 then return jsonb_build_object('ok', false, 'error', 'invalid_amount'); end if;
  if p_work_minor is null or p_work_minor < 0 or p_expenses_minor is null or p_expenses_minor < 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount'); end if;
  select * into dep from public.agreement_deposits where agreement_id = a.id;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_deposit'); end if;
  if p_refund_minor > dep.amount_minor then return jsonb_build_object('ok', false, 'error', 'invalid_amount'); end if;
  if exists (select 1 from public.agreement_deposit_refunds where agreement_id = a.id) then
    return jsonb_build_object('ok', false, 'error', 'refund_already_requested'); end if;
  if exists (select 1 from public.agreement_settlements where agreement_id = a.id and status = 'accepted') then
    return jsonb_build_object('ok', false, 'error', 'already_settled'); end if;
  if a.status::text = 'approved' and not exists (
    select 1 from public.agreement_settlements where agreement_id = a.id and kind = 'request' and status = 'open'
  ) then
    return jsonb_build_object('ok', false, 'error', 'invalid_state');
  end if;
  update public.agreement_settlements set status = 'superseded'
    where agreement_id = a.id and status = 'open';
  insert into public.agreement_settlements
    (agreement_id, kind, proposed_by, proposed_by_name, refund_minor, work_completed_minor, expenses_minor, message, status)
  values (a.id, 'proposal', 'creator', left(btrim(p_name), 120), p_refund_minor, p_work_minor, p_expenses_minor,
    left(btrim(p_message), 2000), 'open')
  returning id into new_id;
  perform public._event(a.id, null, a.current_version, 'settlement_proposed', 'creator', left(btrim(p_name), 120), 'recorded_by_app',
    'Settlement proposed: refund ' || p_refund_minor || ' ' || a.currency || ' (work ' || p_work_minor || ', expenses ' || p_expenses_minor || ').');
  return jsonb_build_object('ok', true, 'settlement_id', new_id);
end $$;

create or replace function public.propose_settlement_customer(
  p_token_hash text, p_refund_minor bigint, p_work_minor bigint, p_expenses_minor bigint,
  p_message text, p_name text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  l public.share_links%rowtype;
  a public.agreements%rowtype;
  dep public.agreement_deposits%rowtype;
  new_id uuid;
begin
  if coalesce(btrim(p_name), '') = '' then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;
  if coalesce(btrim(p_message), '') = '' then return jsonb_build_object('ok', false, 'error', 'message_required'); end if;
  if p_refund_minor is null or p_refund_minor < 0 then return jsonb_build_object('ok', false, 'error', 'invalid_amount'); end if;
  if p_work_minor is null or p_work_minor < 0 or p_expenses_minor is null or p_expenses_minor < 0 then
    return jsonb_build_object('ok', false, 'error', 'invalid_amount'); end if;
  select * into l from public.share_links where token_hash = p_token_hash and revoked_at is null;
  if not found then return jsonb_build_object('ok', false, 'error', 'invalid_link'); end if;
  select * into a from public.agreements where id = l.agreement_id for update;
  if public._link_expired(l.expires_at) then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  if a.status::text not in ('approved', 'cancelled') then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  select * into dep from public.agreement_deposits where agreement_id = a.id;
  if not found then return jsonb_build_object('ok', false, 'error', 'no_deposit'); end if;
  if p_refund_minor > dep.amount_minor then return jsonb_build_object('ok', false, 'error', 'invalid_amount'); end if;
  if exists (select 1 from public.agreement_deposit_refunds where agreement_id = a.id) then
    return jsonb_build_object('ok', false, 'error', 'refund_already_requested'); end if;
  if exists (select 1 from public.agreement_settlements where agreement_id = a.id and status = 'accepted') then
    return jsonb_build_object('ok', false, 'error', 'already_settled'); end if;
  update public.agreement_settlements set status = 'superseded'
    where agreement_id = a.id and status = 'open';
  insert into public.agreement_settlements
    (agreement_id, kind, proposed_by, proposed_by_name, refund_minor, work_completed_minor, expenses_minor, message, status)
  values (a.id, 'proposal', 'customer', left(btrim(p_name), 120), p_refund_minor, p_work_minor, p_expenses_minor,
    left(btrim(p_message), 2000), 'open')
  returning id into new_id;
  perform public._event(a.id, null, a.current_version, 'settlement_proposed', 'customer', left(btrim(p_name), 120), 'customer_entered',
    'Settlement proposed: refund ' || p_refund_minor || ' ' || a.currency || ' (work ' || p_work_minor || ', expenses ' || p_expenses_minor || ').');
  perform public._notify(a.owner_id, a.id, 'settlement', 'Settlement proposed', a.project_name || ': a refund of ' || p_refund_minor || ' ' || a.currency || ' was proposed.');
  return jsonb_build_object('ok', true, 'settlement_id', new_id);
end $$;

-- ------------------------------------------------------------ accept a settlement (the other side's figure)
-- The refund is recorded FIRST, atomically with the acceptance: if it cannot be
-- recorded, nothing is accepted and no money moves. The server calls Paystack
-- next. An accepted settlement also resolves any open dispute, and cancels the
-- agreement when it is still approved.
create or replace function public.accept_settlement(p_settlement uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.agreement_settlements%rowtype;
  a public.agreements%rowtype;
  d public.agreement_disputes%rowtype;
  refund jsonb := null;
  refund_requested boolean := false;
begin
  select * into s from public.agreement_settlements where id = p_settlement for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into a from public.agreements where id = s.agreement_id and owner_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if s.kind <> 'proposal' or s.status <> 'open' then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  if s.proposed_by <> 'customer' then return jsonb_build_object('ok', false, 'error', 'invalid_state'); end if;
  if a.status::text not in ('approved', 'cancelled') then return jsonb_build_object('ok', false, 'error', 'invalid_state'); end if;
  if coalesce(btrim(p_name), '') = '' then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;
  if s.refund_minor > 0 then
    refund := public.request_settlement_refund(a.id, s.refund_minor, 'settlement_agreed');
    refund_requested := coalesce((refund ->> 'requested')::boolean, false);
    if not refund_requested then return jsonb_build_object('ok', false, 'error', 'refund_already_requested'); end if;
  end if;
  update public.agreement_settlements set status = 'accepted', decided_at = now(),
    decided_by = 'creator', decided_by_name = left(btrim(p_name), 120) where id = s.id;
  if a.status::text = 'approved' then
    update public.agreements set status = 'cancelled', updated_at = now() where id = a.id;
  end if;
  select * into d from public.agreement_disputes where agreement_id = a.id and status = 'open' for update;
  if found then
    update public.agreement_disputes set status = 'resolved', resolved_at = now(),
      resolution = 'Settled — refund of ' || s.refund_minor || ' ' || a.currency || ' agreed by both sides.',
      resolution_refund_minor = s.refund_minor where id = d.id;
    perform public._event(a.id, null, a.current_version, 'dispute_resolved', 'creator', left(btrim(p_name), 120), 'recorded_by_app',
      'Dispute settled: refund of ' || s.refund_minor || ' ' || a.currency || ' agreed by both sides.');
  end if;
  perform public._event(a.id, null, a.current_version, 'settlement_agreed', 'creator', left(btrim(p_name), 120), 'recorded_by_app',
    'Settlement agreed: refund ' || s.refund_minor || ' ' || a.currency || ' of the deposit. The business keeps the rest.');
  perform public._notify(a.owner_id, a.id, 'settlement', 'Settlement agreed',
    'A settlement of ' || s.refund_minor || ' ' || a.currency || ' was agreed for ' || a.project_name || '.');
  return jsonb_build_object('ok', true, 'refund_requested', refund_requested, 'refund_minor', s.refund_minor);
end $$;

create or replace function public.accept_settlement_customer(
  p_token_hash text, p_settlement uuid, p_name text, p_method text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  l public.share_links%rowtype;
  s public.agreement_settlements%rowtype;
  a public.agreements%rowtype;
  d public.agreement_disputes%rowtype;
  refund jsonb := null;
  refund_requested boolean := false;
begin
  if coalesce(btrim(p_name), '') = '' then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;
  if p_method is not null and p_method not in ('whatsapp_code', 'none') then
    return jsonb_build_object('ok', false, 'error', 'invalid_auth_method');
  end if;
  select * into l from public.share_links where token_hash = p_token_hash and revoked_at is null;
  if not found then return jsonb_build_object('ok', false, 'error', 'invalid_link'); end if;
  select * into a from public.agreements where id = l.agreement_id for update;
  if public._link_expired(l.expires_at) then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  select * into s from public.agreement_settlements where id = p_settlement and agreement_id = a.id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if s.kind <> 'proposal' or s.status <> 'open' then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  if s.proposed_by <> 'creator' then return jsonb_build_object('ok', false, 'error', 'invalid_state'); end if;
  if a.status::text not in ('approved', 'cancelled') then return jsonb_build_object('ok', false, 'error', 'invalid_state'); end if;
  if s.refund_minor > 0 then
    refund := public.request_settlement_refund(a.id, s.refund_minor, 'settlement_agreed');
    refund_requested := coalesce((refund ->> 'requested')::boolean, false);
    if not refund_requested then return jsonb_build_object('ok', false, 'error', 'refund_already_requested'); end if;
  end if;
  update public.agreement_settlements set status = 'accepted', decided_at = now(),
    decided_by = 'customer', decided_by_name = left(btrim(p_name), 120) where id = s.id;
  if a.status::text = 'approved' then
    update public.agreements set status = 'cancelled', updated_at = now() where id = a.id;
  end if;
  select * into d from public.agreement_disputes where agreement_id = a.id and status = 'open' for update;
  if found then
    update public.agreement_disputes set status = 'resolved', resolved_at = now(),
      resolution = 'Settled — refund of ' || s.refund_minor || ' ' || a.currency || ' agreed by both sides.',
      resolution_refund_minor = s.refund_minor where id = d.id;
    perform public._event(a.id, null, a.current_version, 'dispute_resolved', 'customer', left(btrim(p_name), 120), 'customer_entered',
      'Dispute settled: refund of ' || s.refund_minor || ' ' || a.currency || ' agreed by both sides.');
  end if;
  perform public._event(a.id, null, a.current_version, 'settlement_agreed', 'customer', left(btrim(p_name), 120), 'customer_entered',
    'Settlement agreed: refund ' || s.refund_minor || ' ' || a.currency || ' of the deposit. The business keeps the rest.' ||
    case when p_method = 'whatsapp_code' then ' Agreed with a 6-digit WhatsApp code.' else '' end);
  perform public._notify(a.owner_id, a.id, 'settlement', 'Settlement agreed',
    'A settlement of ' || s.refund_minor || ' ' || a.currency || ' was agreed for ' || a.project_name || '.');
  return jsonb_build_object('ok', true, 'refund_requested', refund_requested, 'refund_minor', s.refund_minor);
end $$;

-- ------------------------------------------------------------ reject a settlement (the other side's figure)
create or replace function public.reject_settlement(p_settlement uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.agreement_settlements%rowtype;
  a public.agreements%rowtype;
begin
  select * into s from public.agreement_settlements where id = p_settlement for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into a from public.agreements where id = s.agreement_id and owner_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if s.kind <> 'proposal' or s.status <> 'open' then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  if s.proposed_by <> 'customer' then return jsonb_build_object('ok', false, 'error', 'invalid_state'); end if;
  if coalesce(btrim(p_name), '') = '' then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;
  update public.agreement_settlements set status = 'rejected', decided_at = now(),
    decided_by = 'creator', decided_by_name = left(btrim(p_name), 120) where id = s.id;
  perform public._event(a.id, null, a.current_version, 'settlement_rejected', 'creator', left(btrim(p_name), 120), 'recorded_by_app',
    'Settlement proposal rejected. The existing terms stay in place.');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.reject_settlement_customer(p_token_hash text, p_settlement uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  l public.share_links%rowtype;
  s public.agreement_settlements%rowtype;
  a public.agreements%rowtype;
begin
  if coalesce(btrim(p_name), '') = '' then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;
  select * into l from public.share_links where token_hash = p_token_hash and revoked_at is null;
  if not found then return jsonb_build_object('ok', false, 'error', 'invalid_link'); end if;
  select * into a from public.agreements where id = l.agreement_id for update;
  if public._link_expired(l.expires_at) then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  select * into s from public.agreement_settlements where id = p_settlement and agreement_id = a.id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if s.kind <> 'proposal' or s.status <> 'open' then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  if s.proposed_by <> 'creator' then return jsonb_build_object('ok', false, 'error', 'invalid_state'); end if;
  update public.agreement_settlements set status = 'rejected', decided_at = now(),
    decided_by = 'customer', decided_by_name = left(btrim(p_name), 120) where id = s.id;
  perform public._event(a.id, null, a.current_version, 'settlement_rejected', 'customer', left(btrim(p_name), 120), 'customer_entered',
    'Settlement proposal rejected. The existing terms stay in place.');
  perform public._notify(a.owner_id, a.id, 'settlement', 'Settlement rejected', a.project_name || ': the settlement proposal was rejected.');
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------ raise a dispute
-- Either side can raise one when the agreement is approved, completed or
-- cancelled. The open proposal is frozen as 'disputed' — it stays as evidence
-- and can never be accepted afterwards — but the thread stays open for a new
-- proposal, so an accepted settlement can still resolve the dispute.
create or replace function public.raise_dispute(
  p_agreement uuid, p_reason text, p_statement text, p_name text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.agreements%rowtype;
  new_id uuid;
begin
  select * into a from public.agreements where id = p_agreement and owner_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if a.status::text not in ('approved', 'completed', 'cancelled') then return jsonb_build_object('ok', false, 'error', 'invalid_state'); end if;
  if coalesce(btrim(p_name), '') = '' then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;
  if p_reason not in ('refund_amount', 'work_completed', 'expenses', 'balance_payment', 'quality_delivery', 'other') then
    return jsonb_build_object('ok', false, 'error', 'invalid_reason');
  end if;
  if coalesce(btrim(p_statement), '') = '' then return jsonb_build_object('ok', false, 'error', 'message_required'); end if;
  if exists (select 1 from public.agreement_disputes where agreement_id = a.id and status = 'open') then
    return jsonb_build_object('ok', false, 'error', 'dispute_open');
  end if;
  insert into public.agreement_disputes
    (agreement_id, raised_by, raised_by_name, reason, statement, status)
  values (a.id, 'creator', left(btrim(p_name), 120), p_reason, left(btrim(p_statement), 2000), 'open')
  returning id into new_id;
  update public.agreement_settlements set status = 'disputed'
    where agreement_id = a.id and status = 'open';
  perform public._event(a.id, null, a.current_version, 'dispute_raised', 'creator', left(btrim(p_name), 120), 'recorded_by_app',
    'Dispute raised (' || p_reason || '): ' || left(btrim(p_statement), 500));
  return jsonb_build_object('ok', true, 'dispute_id', new_id);
end $$;

create or replace function public.raise_dispute_customer(
  p_token_hash text, p_reason text, p_statement text, p_name text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  l public.share_links%rowtype;
  a public.agreements%rowtype;
  new_id uuid;
begin
  if coalesce(btrim(p_name), '') = '' then return jsonb_build_object('ok', false, 'error', 'name_required'); end if;
  if p_reason not in ('refund_amount', 'work_completed', 'expenses', 'balance_payment', 'quality_delivery', 'other') then
    return jsonb_build_object('ok', false, 'error', 'invalid_reason');
  end if;
  if coalesce(btrim(p_statement), '') = '' then return jsonb_build_object('ok', false, 'error', 'message_required'); end if;
  select * into l from public.share_links where token_hash = p_token_hash and revoked_at is null;
  if not found then return jsonb_build_object('ok', false, 'error', 'invalid_link'); end if;
  select * into a from public.agreements where id = l.agreement_id for update;
  if public._link_expired(l.expires_at) then return jsonb_build_object('ok', false, 'error', 'expired'); end if;
  if a.status::text not in ('approved', 'completed', 'cancelled') then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  if exists (select 1 from public.agreement_disputes where agreement_id = a.id and status = 'open') then
    return jsonb_build_object('ok', false, 'error', 'dispute_open');
  end if;
  insert into public.agreement_disputes
    (agreement_id, raised_by, raised_by_name, reason, statement, status)
  values (a.id, 'customer', left(btrim(p_name), 120), p_reason, left(btrim(p_statement), 2000), 'open')
  returning id into new_id;
  update public.agreement_settlements set status = 'disputed'
    where agreement_id = a.id and status = 'open';
  perform public._event(a.id, null, a.current_version, 'dispute_raised', 'customer', left(btrim(p_name), 120), 'customer_entered',
    'Dispute raised (' || p_reason || '): ' || left(btrim(p_statement), 500));
  perform public._notify(a.owner_id, a.id, 'dispute', 'Dispute raised', a.project_name || ': ' || left(btrim(p_statement), 200));
  return jsonb_build_object('ok', true, 'dispute_id', new_id);
end $$;

-- ------------------------------------------------------------ resolve a dispute without moving money
-- A resolution that moves money goes through an accepted settlement instead, so
-- both sides approve the figure first. This records what was decided when no
-- refund is part of it.
create or replace function public.resolve_dispute(p_dispute uuid, p_resolution text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  d public.agreement_disputes%rowtype;
  a public.agreements%rowtype;
begin
  select * into d from public.agreement_disputes where id = p_dispute for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  select * into a from public.agreements where id = d.agreement_id and owner_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if d.status <> 'open' then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  if coalesce(btrim(p_resolution), '') = '' then return jsonb_build_object('ok', false, 'error', 'message_required'); end if;
  update public.agreement_disputes set status = 'resolved', resolved_at = now(),
    resolution = left(btrim(p_resolution), 2000), resolution_refund_minor = null where id = d.id;
  perform public._event(a.id, null, a.current_version, 'dispute_resolved', 'creator', null, 'recorded_by_app',
    'Dispute resolved: ' || left(btrim(p_resolution), 500));
  return jsonb_build_object('ok', true);
end $$;

-- ------------------------------------------------------------ customer_get: balance, settlement, dispute keys
-- Same result as 20261115, plus 'balance_payment', 'settlement' and 'dispute'. No other key changes.
create or replace function public.customer_get(p_token_hash text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  l public.share_links%rowtype;
  a public.agreements%rowtype;
  v public.agreement_versions%rowtype;
  v1 public.agreement_versions%rowtype;
  cr public.change_requests%rowtype;
  ap public.version_approvals%rowtype;
  pr public.profiles%rowtype;
  dep public.agreement_deposits%rowtype;
  rf public.agreement_deposit_refunds%rowtype;
  bp public.agreement_balance_payments%rowtype;
  st public.agreement_settlements%rowtype;
  dp public.agreement_disputes%rowtype;
  creator text;
  change jsonb := null;
  approval jsonb := null;
  deposit jsonb := null;
  refund jsonb := null;
  balance_payment jsonb := null;
  settlement jsonb := null;
  dispute jsonb := null;
  progress jsonb;
  progress_percent integer := 0;
begin
  select * into l from public.share_links where token_hash = p_token_hash;
  if not found then return jsonb_build_object('link_state', 'invalid'); end if;
  if l.revoked_at is not null then return jsonb_build_object('link_state', 'revoked'); end if;
  if public._link_expired(l.expires_at) then return jsonb_build_object('link_state', 'expired'); end if;

  select * into a from public.agreements where id = l.agreement_id;
  select * into pr from public.profiles where id = a.owner_id;
  creator := coalesce(nullif(pr.business_name, ''), nullif(pr.display_name, ''), 'The creator');
  select * into v from public.agreement_versions where agreement_id = a.id and version_number = a.current_version;
  select * into v1 from public.agreement_versions where agreement_id = a.id and version_number = 1;
  select * into ap from public.version_approvals where agreement_id = a.id and version_number = a.current_version;
  if found then
    approval := jsonb_build_object('approved_at', ap.approved_at, 'approved_by_name', ap.approved_by_name,
      'auth_method', ap.auth_method, 'verified_email', ap.verified_email, 'email_matches_customer', ap.email_matches_customer);
  end if;
  select * into cr from public.change_requests
    where agreement_id = a.id and status in ('pending', 'clarification_requested') limit 1;
  if found then
    change := jsonb_build_object(
      'id', cr.id, 'status', cr.status, 'description', cr.description, 'reason', cr.reason,
      'notes_for_customer', cr.notes_for_customer, 'proposed_terms', cr.proposed_terms,
      'price_delta_minor', cr.price_delta_minor, 'extra_revision_fee_minor', cr.extra_revision_fee_minor,
      'base_version', cr.base_version);
  end if;
  select * into dep from public.agreement_deposits where agreement_id = a.id;
  if found then
    deposit := jsonb_build_object('amount_minor', dep.amount_minor, 'currency', dep.currency, 'paid_at', dep.paid_at);
  end if;
  select * into rf from public.agreement_deposit_refunds where agreement_id = a.id;
  if found then
    refund := jsonb_build_object('amount_minor', rf.amount_minor, 'currency', rf.currency,
      'status', rf.status, 'refunded_at', rf.processed_at);
  end if;
  select * into bp from public.agreement_balance_payments where agreement_id = a.id;
  if found then
    balance_payment := jsonb_build_object('amount_minor', bp.amount_minor, 'currency', bp.currency, 'paid_at', bp.paid_at);
  end if;
  select * into st from public.agreement_settlements where agreement_id = a.id order by created_at desc limit 1;
  if found then
    settlement := jsonb_build_object('id', st.id, 'kind', st.kind, 'proposed_by', st.proposed_by,
      'proposed_by_name', st.proposed_by_name, 'refund_minor', st.refund_minor,
      'work_completed_minor', st.work_completed_minor, 'expenses_minor', st.expenses_minor,
      'message', st.message, 'status', st.status, 'created_at', st.created_at, 'decided_at', st.decided_at);
  end if;
  select * into dp from public.agreement_disputes where agreement_id = a.id order by created_at desc limit 1;
  if found then
    dispute := jsonb_build_object('id', dp.id, 'raised_by', dp.raised_by, 'raised_by_name', dp.raised_by_name,
      'reason', dp.reason, 'statement', dp.statement, 'status', dp.status, 'resolution', dp.resolution,
      'created_at', dp.created_at, 'resolved_at', dp.resolved_at);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('body', u.body, 'percent', u.percent, 'created_at', u.created_at)
           order by u.created_at desc), '[]'::jsonb)
    into progress
    from public.agreement_progress_updates u where u.agreement_id = a.id;
  select coalesce((select u.percent from public.agreement_progress_updates u
    where u.agreement_id = a.id order by u.created_at desc limit 1), 0) into progress_percent;

  return jsonb_build_object(
    'link_state', 'ok',
    'creator_name', creator,
    'business', jsonb_build_object(
      'email', nullif(pr.business_email, ''), 'phone', nullif(pr.business_phone, ''),
      'website', nullif(pr.business_website, ''), 'address', nullif(pr.business_address, '')),
    'status', a.status,
    'version', a.current_version,
    'terms', v.terms,
    'original_terms', v1.terms,
    'approval', approval,
    'change', change,
    'deposit', deposit,
    'refund', refund,
    'balance_payment', balance_payment,
    'settlement', settlement,
    'dispute', dispute,
    'progress', progress,
    'progress_percent', progress_percent,
    'revisions_used', a.revisions_used);
end $$;

-- ------------------------------------------------------------ portal_agreement: balance, settlement, dispute keys
-- Same result as 20261115, plus 'balance_payment', 'settlement' and 'dispute'. No other key changes.
create or replace function public.portal_agreement(p_agreement uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid(); a public.agreements%rowtype; pr public.profiles%rowtype; v public.agreement_versions%rowtype;
        versions jsonb; changes jsonb; progress jsonb; progress_percent integer := 0; dep public.agreement_deposits%rowtype;
        deposit jsonb := null; rf public.agreement_deposit_refunds%rowtype; refund jsonb := null;
        bp public.agreement_balance_payments%rowtype; balance_payment jsonb := null;
        st public.agreement_settlements%rowtype; settlement jsonb := null;
        dp public.agreement_disputes%rowtype; dispute jsonb := null;
begin
  if uid is null then raise exception 'not_authenticated'; end if;
  select a2.* into a from public.agreements a2
    join public.customers cu on cu.id = a2.customer_id and cu.claimed_by = uid
    where a2.id = p_agreement and a2.status::text <> 'draft';
  if not found then return null; end if;
  select * into pr from public.profiles where id = a.owner_id;
  select * into v from public.agreement_versions where agreement_id = a.id and version_number = a.current_version;

  select coalesce(jsonb_agg(jsonb_build_object(
      'version', av.version_number, 'created_at', av.created_at, 'terms', av.terms,
      'approved_at', ap.approved_at, 'approved_by_name', ap.approved_by_name, 'auth_method', ap.auth_method,
      'verified_email', ap.verified_email, 'email_matches_customer', ap.email_matches_customer) order by av.version_number desc), '[]'::jsonb)
    into versions
    from public.agreement_versions av
    left join public.version_approvals ap on ap.agreement_id = av.agreement_id and ap.version_number = av.version_number
    where av.agreement_id = a.id;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'status', c.status, 'description', c.description, 'reason', c.reason,
      'price_delta_minor', c.price_delta_minor, 'extra_revision_fee_minor', c.extra_revision_fee_minor,
      'new_amount_minor', (c.proposed_terms ->> 'amount_minor')::bigint,
      'new_delivery_date', c.proposed_terms ->> 'delivery_date', 'created_at', c.created_at,
      'decided_at', c.decided_at, 'decided_by_name', c.decided_by_name, 'auth_method', c.decided_auth_method,
      'verified_email', c.decided_verified_email, 'email_matches_customer', c.decided_email_matches) order by c.created_at desc), '[]'::jsonb)
    into changes from public.change_requests c where c.agreement_id = a.id;

  select coalesce(jsonb_agg(jsonb_build_object('body', u.body, 'percent', u.percent, 'created_at', u.created_at)
           order by u.created_at desc), '[]'::jsonb)
    into progress from public.agreement_progress_updates u where u.agreement_id = a.id;
  select coalesce((select u.percent from public.agreement_progress_updates u
    where u.agreement_id = a.id order by u.created_at desc limit 1), 0) into progress_percent;
  select * into dep from public.agreement_deposits where agreement_id = a.id;
  if found then
    deposit := jsonb_build_object('amount_minor', dep.amount_minor, 'currency', dep.currency, 'paid_at', dep.paid_at);
  end if;
  select * into rf from public.agreement_deposit_refunds where agreement_id = a.id;
  if found then
    refund := jsonb_build_object('amount_minor', rf.amount_minor, 'currency', rf.currency,
      'status', rf.status, 'refunded_at', rf.processed_at);
  end if;
  select * into bp from public.agreement_balance_payments where agreement_id = a.id;
  if found then
    balance_payment := jsonb_build_object('amount_minor', bp.amount_minor, 'currency', bp.currency, 'paid_at', bp.paid_at);
  end if;
  select * into st from public.agreement_settlements where agreement_id = a.id order by created_at desc limit 1;
  if found then
    settlement := jsonb_build_object('id', st.id, 'kind', st.kind, 'proposed_by', st.proposed_by,
      'proposed_by_name', st.proposed_by_name, 'refund_minor', st.refund_minor,
      'work_completed_minor', st.work_completed_minor, 'expenses_minor', st.expenses_minor,
      'message', st.message, 'status', st.status, 'created_at', st.created_at, 'decided_at', st.decided_at);
  end if;
  select * into dp from public.agreement_disputes where agreement_id = a.id order by created_at desc limit 1;
  if found then
    dispute := jsonb_build_object('id', dp.id, 'raised_by', dp.raised_by, 'raised_by_name', dp.raised_by_name,
      'reason', dp.reason, 'statement', dp.statement, 'status', dp.status, 'resolution', dp.resolution,
      'created_at', dp.created_at, 'resolved_at', dp.resolved_at);
  end if;

  return jsonb_build_object(
    'id', a.id, 'project_name', a.project_name, 'status', a.status, 'currency', a.currency,
    'amount_minor', a.current_amount_minor, 'delivery_date', a.current_delivery_date, 'version', a.current_version,
    'business', jsonb_build_object(
      'name', coalesce(nullif(pr.business_name, ''), nullif(pr.display_name, ''), 'A business'),
      'email', nullif(pr.business_email, ''), 'phone', nullif(pr.business_phone, ''),
      'website', nullif(pr.business_website, ''), 'address', nullif(pr.business_address, '')),
    'terms', v.terms, 'versions', versions, 'changes', changes,
    'deposit', deposit, 'refund', refund, 'balance_payment', balance_payment,
    'settlement', settlement, 'dispute', dispute,
    'progress', progress, 'progress_percent', progress_percent,
    'revisions_used', a.revisions_used);
end $$;

-- ------------------------------------------------------------ privileges
revoke execute on function public.agreement_balance_payments_guard() from public, anon, authenticated;
revoke execute on function public.agreement_settlements_guard() from public, anon, authenticated;
revoke execute on function public.agreement_disputes_guard() from public, anon, authenticated;
revoke execute on function public.request_settlement_refund(uuid, bigint, text) from public, anon, authenticated;
revoke execute on function public.cancel_agreement(uuid) from public, anon, authenticated;
revoke execute on function public.paystack_create_transaction(uuid, text, text, uuid, integer) from public, anon, authenticated;
revoke execute on function public.paystack_activate(text, bigint, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.request_cancellation(text, text, text) from public, anon, authenticated;
revoke execute on function public.decline_cancellation_request(uuid) from public, anon, authenticated;
revoke execute on function public.propose_settlement(uuid, bigint, bigint, bigint, text, text) from public, anon, authenticated;
revoke execute on function public.propose_settlement_customer(text, bigint, bigint, bigint, text, text) from public, anon, authenticated;
revoke execute on function public.accept_settlement(uuid, text) from public, anon, authenticated;
revoke execute on function public.accept_settlement_customer(text, uuid, text, text) from public, anon, authenticated;
revoke execute on function public.reject_settlement(uuid, text) from public, anon, authenticated;
revoke execute on function public.reject_settlement_customer(text, uuid, text) from public, anon, authenticated;
revoke execute on function public.raise_dispute(uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.raise_dispute_customer(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.resolve_dispute(uuid, text) from public, anon, authenticated;
revoke execute on function public.customer_get(text) from public, anon, authenticated;
revoke execute on function public.portal_agreement(uuid) from public, anon, authenticated;

grant execute on function public.request_settlement_refund(uuid, bigint, text) to service_role;
grant execute on function public.cancel_agreement(uuid) to authenticated;
grant execute on function public.paystack_create_transaction(uuid, text, text, uuid, integer) to service_role;
grant execute on function public.paystack_activate(text, bigint, text, text, text, text) to service_role;
grant execute on function public.request_cancellation(text, text, text) to service_role;
grant execute on function public.decline_cancellation_request(uuid) to authenticated;
grant execute on function public.propose_settlement(uuid, bigint, bigint, bigint, text, text) to authenticated;
grant execute on function public.propose_settlement_customer(text, bigint, bigint, bigint, text, text) to service_role;
grant execute on function public.accept_settlement(uuid, text) to authenticated;
grant execute on function public.accept_settlement_customer(text, uuid, text, text) to service_role;
grant execute on function public.reject_settlement(uuid, text) to authenticated;
grant execute on function public.reject_settlement_customer(text, uuid, text) to service_role;
grant execute on function public.raise_dispute(uuid, text, text, text) to authenticated;
grant execute on function public.raise_dispute_customer(text, text, text, text) to service_role;
grant execute on function public.resolve_dispute(uuid, text) to authenticated;
grant execute on function public.customer_get(text) to service_role;
grant execute on function public.portal_agreement(uuid) to authenticated;
