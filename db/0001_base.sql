-- Lets PostgreSQL itself refuse two stays that overlap in one room.
create extension if not exists btree_gist;
