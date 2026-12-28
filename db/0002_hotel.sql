-- One table per kind of thing in src/core/types.ts, with the same fields.
-- A day is a whole number, days since 1 January 1970 in the hotel's own calendar. A moment is milliseconds since 1970. Money is whole smallest units.
-- The program checks every rule before it writes. What is checked again here is what must stay true even if the program has a mistake.

create table hotels (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{4,40}$'),
  -- Goes up by one with every recorded change.
  version integer not null default 1 check (version > 0),
  name text not null check (name <> ''),
  timezone text not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  check_in_from integer not null check (check_in_from between 0 and 1439),
  check_out_by integer not null check (check_out_by between 0 and 1439),
  clean_from integer not null check (clean_from between 0 and 1439),
  clean_until integer not null check (clean_until between 0 and 1439),
  day_starts integer not null check (day_starts between 0 and 720),
  building jsonb not null,
  rules jsonb not null default '{}',
  facts jsonb not null default '{}',
  open_day integer not null,
  service_every integer not null check (service_every between 0 and 14),
  second_look boolean not null,
  clock_shift bigint not null default 0,
  demo boolean not null default false,
  next_ref integer not null check (next_ref > 0),
  made_at bigint not null,
  -- When this version was written. A server that remembers a hotel compares both, because after a backup the same number can mean something else.
  saved_at bigint not null,
  -- When somebody last looked at it or changed it. Demo hotels that nobody looks at are deleted.
  used_at bigint not null,
  check (clean_from < clean_until)
);
create index hotels_old_demos on hotels (used_at) where demo;

create table types (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  name text not null check (name <> ''),
  beds text not null,
  sleeps integer not null check (sleeps between 1 and 20),
  price integer not null check (price > 0),
  clean_minutes integer not null check (clean_minutes between 5 and 480),
  position integer not null,
  primary key (hotel_id, id),
  -- Checked when everything of a change is written, so two types can trade names.
  constraint types_name exclude using btree (hotel_id with =, lower(name) with =) deferrable initially deferred
);

create table staff (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  name text not null check (name <> ''),
  role text not null check (role in ('manager', 'desk', 'cleaner')),
  email text not null default '',
  active boolean not null,
  away_on integer,
  primary key (hotel_id, id)
);

create table rooms (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  number text not null check (number <> ''),
  floor integer not null,
  type_id text not null,
  wing text not null,
  side text not null check (side in ('north', 'south', 'east', 'west')),
  slot integer not null,
  clean text not null check (clean in ('dirty', 'cleaning', 'clean', 'checked')),
  clean_since bigint,
  cleaned_by text,
  cleaner_id text,
  clean_order integer not null,
  dnd boolean not null,
  dnd_since integer,
  since integer not null,
  retired boolean not null,
  until integer,
  -- The types it had before, so that nights that are over stay with the type they were sold as.
  earlier jsonb,
  primary key (hotel_id, id),
  check (retired = (until is not null)),
  foreign key (hotel_id, type_id) references types deferrable initially deferred,
  foreign key (hotel_id, cleaned_by) references staff deferrable initially deferred,
  foreign key (hotel_id, cleaner_id) references staff deferrable initially deferred,
  -- Every number and every place belongs to one room. Checked when everything of a change is written, so rooms can trade places.
  constraint rooms_number exclude using btree (hotel_id with =, lower(number) with =) where (not retired) deferrable initially deferred,
  constraint rooms_place exclude using btree (hotel_id with =, wing with =, floor with =, side with =, slot with =) where (not retired) deferrable initially deferred
);

create table guests (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  name text not null check (name <> ''),
  email text not null default '',
  phone text not null default '',
  -- Their personal details were removed for good.
  forgotten boolean not null,
  -- What they can be found by. The program writes it: searchText() in src/core/find.ts.
  search text not null,
  primary key (hotel_id, id)
);

create table bookings (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  ref integer not null,
  guest_id text not null,
  status text not null check (status in ('booked', 'in', 'out', 'cancelled', 'noshow')),
  type_id text not null,
  from_day integer not null,
  to_day integer not null,
  people integer not null check (people between 1 and 99),
  eta integer check (eta between 0 and 1679),
  source text not null,
  prices integer[] not null check (0 <= all (prices)),
  id_seen boolean not null default false,
  made_at bigint not null,
  in_at bigint,
  out_at bigint,
  ended_at bigint,
  booked_to integer,
  let_off boolean not null,
  waiting_since bigint,
  leave_by integer check (leave_by between 0 and 1439),
  -- The stay is over and the bill is not: the guest still owes money, or the hotel does. The program writes it, so that nobody forgets an old debt.
  owes boolean not null default false,
  primary key (hotel_id, id),
  unique (hotel_id, ref),
  check (to_day >= from_day),
  -- Whoever stays longer than booked has no price for those nights until somebody agrees one.
  check (status not in ('booked', 'in') or cardinality(prices) >= to_day - from_day),
  foreign key (hotel_id, guest_id) references guests deferrable initially deferred,
  foreign key (hotel_id, type_id) references types deferrable initially deferred
);
create index bookings_guest on bookings (hotel_id, guest_id);
create index bookings_time on bookings (hotel_id, to_day);
create index bookings_open on bookings (hotel_id) where status in ('booked', 'in');
create index bookings_owing on bookings (hotel_id) where owes;

-- One room for some nights: from_day <= night < to_day. For a booking, or closed for a reason.
create table stays (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  room_id text not null,
  booking_id text,
  from_day integer not null,
  to_day integer not null,
  reason text not null default '',
  nights int4range generated always as (int4range(from_day, to_day)) stored,
  primary key (hotel_id, id),
  check (to_day >= from_day),
  foreign key (hotel_id, room_id) references rooms deferrable initially deferred,
  foreign key (hotel_id, booking_id) references bookings deferrable initially deferred,
  -- One room, one night, one guest. Checked when everything of a change is written, so two rooms can be swapped.
  constraint one_guest_a_night exclude using gist (hotel_id with =, room_id with =, nights with &&) deferrable initially deferred
);
create index stays_booking on stays (hotel_id, booking_id);
create index stays_closed on stays (hotel_id, to_day) where booking_id is null;

create table lines (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  booking_id text not null,
  kind text not null check (kind in ('extra', 'fee', 'discount', 'payment', 'refund')),
  text text not null check (text <> ''),
  -- One line can hold the price of a whole stay, which is more than an integer can hold in some currencies.
  cents bigint not null check (cents <> 0),
  at bigint not null,
  by text not null,
  voids text,
  refund text,
  primary key (hotel_id, id),
  -- A line can be taken back only once.
  unique (hotel_id, voids),
  foreign key (hotel_id, booking_id) references bookings deferrable initially deferred,
  foreign key (hotel_id, voids) references lines deferrable initially deferred,
  foreign key (hotel_id, refund) references lines deferrable initially deferred
);
create index lines_booking on lines (hotel_id, booking_id);
create index lines_time on lines (hotel_id, at);

create table notes (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  booking_id text not null,
  text text not null check (text <> ''),
  at bigint not null,
  by text not null,
  primary key (hotel_id, id),
  foreign key (hotel_id, booking_id) references bookings deferrable initially deferred
);
create index notes_booking on notes (hotel_id, booking_id);

create table notices (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  room_id text not null,
  kind text not null check (kind in ('broken', 'inside', 'empty', 'other')),
  text text not null default '',
  at bigint not null,
  by text not null,
  done boolean not null,
  primary key (hotel_id, id),
  foreign key (hotel_id, room_id) references rooms deferrable initially deferred
);
create index notices_open on notices (hotel_id) where not done;
create index notices_time on notices (hotel_id, at);

create table threads (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  guest_id text,
  name text not null,
  via text not null,
  open boolean not null,
  enquiry jsonb,
  at bigint not null,
  forgotten boolean not null,
  search text not null,
  primary key (hotel_id, id),
  foreign key (hotel_id, guest_id) references guests deferrable initially deferred
);
create index threads_guest on threads (hotel_id, guest_id);
create index threads_open on threads (hotel_id) where open;
create index threads_time on threads (hotel_id, at);

create table messages (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  thread_id text not null,
  sender text not null check (sender in ('guest', 'hotel')),
  text text not null check (text <> ''),
  at bigint not null,
  by text not null,
  primary key (hotel_id, id),
  foreign key (hotel_id, thread_id) references threads deferrable initially deferred
);
create index messages_thread on messages (hotel_id, thread_id);

create table rates (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  type_id text not null,
  day integer not null,
  price integer check (price > 0),
  min_stay integer check (min_stay between 2 and 30),
  primary key (hotel_id, id),
  unique (hotel_id, type_id, day),
  check (price is not null or min_stay is not null),
  foreign key (hotel_id, type_id) references types deferrable initially deferred
);

-- The permanent record. id is the number the browser gave its request, so a request that arrives twice is done once.
create table log (
  hotel_id text not null references hotels on delete cascade,
  id text not null,
  version integer not null,
  at bigint not null,
  staff_id text,
  by text not null,
  via text not null check (via in ('hand', 'ai', 'clock')),
  asked text not null default '',
  lines text[] not null,
  jobs text[] not null,
  changes jsonb not null,
  undo text not null check (undo in ('yes', 'final', 'undone', 'undo')),
  undoes text,
  -- Every booking, guest, conversation and room that it touched, so that the story of one of them can be read. The program writes it: aboutOf() in src/core/entries.ts.
  about text[] not null default '{}',
  primary key (hotel_id, id),
  foreign key (hotel_id, undoes) references log
);
-- In the same order as the browser sorts: by the bytes of the id, not by the rules of a language.
create index log_newest on log (hotel_id, version desc, id collate "C");
create index log_about on log using gin (about);

-- Lines, messages and the record can only grow. There are two exceptions: old demo hotels, and a guest whose personal details must go.
create function only_grows() returns trigger language plpgsql as $$
begin
  if current_setting('guest_ai.cleaning', true) = 'on' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  -- One thing may change in the record: that an entry was undone.
  if tg_table_name = 'log' and tg_op = 'UPDATE' then
    if old.undo = 'yes' and new.undo = 'undone' then
      old.undo := new.undo;
      if old is not distinct from new then
        return new;
      end if;
    end if;
  end if;
  raise exception 'Rows in "%" can never be changed or removed.', tg_table_name;
end $$;
create trigger lines_only_grow before update or delete on lines for each row execute function only_grows();
create trigger messages_only_grow before update or delete on messages for each row execute function only_grows();
create trigger log_only_grows before update or delete on log for each row execute function only_grows();

-- Somebody whose personal details were removed, while what others wrote about them long ago is still being cleaned. The details are kept here until that is done, and not a moment longer.
create table removals (
  id bigint generated always as identity primary key,
  hotel_id text not null references hotels on delete cascade,
  who jsonb not null,
  -- How far it has come: the table, and the last row that was read there.
  part integer not null default 0,
  last text not null default ''
);
create index removals_hotel on removals (hotel_id);

-- ---- Signing in
create table accounts (
  hotel_id text not null,
  staff_id text not null,
  -- In small letters. One address belongs to one person in one hotel.
  email text not null unique check (email = lower(email) and email <> ''),
  password text not null,
  -- The fingerprint of the code that lets this manager in again without the password.
  recovery text not null default '',
  primary key (hotel_id, staff_id),
  foreign key (hotel_id, staff_id) references staff on delete cascade
);
create table sessions (
  -- Only the fingerprint is kept. Whoever reads this table cannot sign in with it.
  id text primary key,
  hotel_id text not null,
  staff_id text not null,
  made_at bigint not null,
  used_at bigint not null,
  ends_at bigint not null,
  -- When the browser last got its cookie. It throws the cookie away when that is too long ago.
  cookie_at bigint not null,
  foreign key (hotel_id, staff_id) references staff on delete cascade
);
create index sessions_staff on sessions (hotel_id, staff_id);
create index sessions_end on sessions (ends_at);
-- Browsers in which somebody has signed in before. A stranger who types wrong passwords cannot keep them out.
create table browsers (
  id text not null,
  hotel_id text not null,
  staff_id text not null,
  used_at bigint not null,
  primary key (id, hotel_id, staff_id),
  foreign key (hotel_id, staff_id) references staff on delete cascade
);
create index browsers_staff on browsers (hotel_id, staff_id);
-- A link that lets a colleague choose a password. It ends when whoever made it is no manager any more.
create table invites (
  id text primary key,
  hotel_id text not null,
  staff_id text not null,
  made_by text not null,
  ends_at bigint not null,
  foreign key (hotel_id, staff_id) references staff on delete cascade,
  foreign key (hotel_id, made_by) references staff on delete cascade
);
-- What was tried lately and may not be tried too often: wrong passwords, new demo hotels.
create table tries (
  id bigint generated always as identity primary key,
  key text not null,
  at bigint not null
);
create index tries_key on tries (key, at);
-- How many questions went to Claude on a day. who: a hotel, or all demo hotels together.
create table questions (
  who text not null,
  day integer not null,
  asked integer not null,
  primary key (who, day)
);
