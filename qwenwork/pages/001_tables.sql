-- Gatehouse tables for the QwenWork Pages database. Each table keeps one JSON
-- document per row, the same shape as the local files under var/.
-- Safe to run more than once. Table names carry no schema prefix (Pages rule).
create table if not exists events        (id text primary key, doc jsonb not null);
create table if not exists holds         (id text primary key, doc jsonb not null);
create table if not exists "approvedDomains" (id text primary key, doc jsonb not null);
create table if not exists snapshots     (id text primary key, doc jsonb not null);
create table if not exists sessions      (id text primary key, doc jsonb not null);
create table if not exists outbox        (id text primary key, doc jsonb not null);
create table if not exists confirmations (id text primary key, doc jsonb not null);
create table if not exists trials        (id text primary key, doc jsonb not null);
create table if not exists briefings     (id text primary key, doc jsonb not null);
create table if not exists watch         (id text primary key, doc jsonb not null);
create table if not exists keys          (id text primary key, doc jsonb not null);
create table if not exists files         (id text primary key, doc jsonb not null);
create table if not exists duties        (id text primary key, doc jsonb not null);
create table if not exists rule_drafts   (id text primary key, doc jsonb not null);
create table if not exists settings      (id text primary key, doc jsonb not null);
