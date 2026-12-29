-- What a hotel needs beyond its rooms: bookings that came from another program, several rooms for one party, taxes, things it sells, a page on which guests book, and what happens by itself.

alter table hotels
  add column taxes jsonb not null default '[]',
  add column extras jsonb not null default '[]',
  -- Address, phone, email and tax number, as they stand on a bill.
  add column contact jsonb not null default '{}',
  add column page jsonb,
  add column auto jsonb not null default '{}';
-- The address of a booking page belongs to one hotel.
create unique index hotels_page on hotels (lower(page->>'slug')) where page is not null;

alter table bookings
  -- The number it has in the program or on the site that it came from. Nothing is taken over twice.
  add column outside text,
  -- Rooms that one party has booked together: the booking of whoever booked them, which points to itself.
  add column lead_id text,
  -- So many nights have their taxes on the bill already, because another program has worked them out.
  add column taxed_nights integer not null default 0 check (taxed_nights >= 0),
  -- Why somebody pays no taxes. Empty for everybody else.
  add column tax_free text not null default '',
  add foreign key (hotel_id, lead_id) references bookings deferrable initially deferred;
create unique index bookings_outside on bookings (hotel_id, outside) where outside is not null;
create index bookings_lead on bookings (hotel_id, lead_id) where lead_id is not null;

-- Something that was sold with the taxes on extras.
alter table lines add column taxed boolean not null default false;
