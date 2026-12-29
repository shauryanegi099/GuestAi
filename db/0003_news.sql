-- What has just changed, for browsers that ask. A server that sleeps between two questions cannot call them (src/server/live.ts).
-- Only the last minutes are here. Whoever was away for longer loads the whole hotel.
create table news (
  hotel_id text not null references hotels on delete cascade,
  version integer not null,
  at bigint not null,
  body text not null,
  primary key (hotel_id, version)
);
