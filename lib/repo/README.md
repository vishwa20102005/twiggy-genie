# Repository layer & Postgres swap

Domain code (`lib/commerce.ts`, `lib/auth.ts`, `lib/agent.ts`) never touches
storage directly. It goes through two interfaces in `lib/repo/types.ts`:

| Interface           | Today (`memory.ts`)                              | Postgres replacement        |
| ------------------- | ------------------------------------------------ | --------------------------- |
| `CatalogRepository` | bundled `data/restaurants.json` + `dishes.json`  | `restaurants`, `dishes`     |
| `StateRepository`   | per-instance maps + signed self-contained ids    | `users`, `carts`, `orders`, `confirmations` |

The factory in `lib/repo/index.ts` is the single switch (`REPO_BACKEND`).

## Why in-memory is safe today

Cart, order and confirmation ids are HMAC-signed and self-contained
(`lib/store.ts`), and the bearer token carries the user profile. Any
serverless instance can therefore serve any request with no shared state;
the maps are only a warm cache. A database becomes necessary when you need
cross-device order history, admin reporting, or revocation — not for the
core order flow.

## Postgres schema (when needed)

```sql
create table restaurants (
  id text primary key, name text not null, city text not null,
  cuisine text not null, description text not null,
  lat double precision not null, lng double precision not null,
  rating numeric(2,1) not null, open_hours text not null,
  is_open boolean not null default true, price_band int not null
);
create table dishes (
  id text primary key,
  restaurant_id text not null references restaurants(id),
  name text not null, veg_type text not null check (veg_type in ('veg','egg','nonveg')),
  jain_friendly boolean not null default false,
  spice_level int not null check (spice_level between 0 and 5),
  allergens text[] not null default '{}',
  price int not null check (price > 0),
  prep_minutes int not null, rating numeric(2,1) not null
);
create index dishes_restaurant_idx on dishes(restaurant_id);
create table users (
  user_id text primary key, email text unique, password_hash text,
  profile jsonb not null, created_at timestamptz not null default now()
);
create table carts (
  user_id text primary key references users(user_id),
  cart jsonb not null, updated_at timestamptz not null default now()
);
create table confirmations (
  id text primary key, user_id text not null,
  payload jsonb not null, expires_at timestamptz not null
);
create table orders (
  id text primary key, user_id text not null,
  payload jsonb not null, total_inr int not null,
  placed_at timestamptz not null, cancelled_at timestamptz
);
```

## Swap steps

1. `npm run validate-data` then generate seed SQL and load it:
   `node scripts/seed.mjs --sql > seed.sql && psql "$DATABASE_URL" -f seed.sql`
2. Add a driver (e.g. `pg`, or a serverless HTTP driver) and implement
   `CatalogRepository` / `StateRepository` in `lib/repo/postgres.ts`.
   Cache the catalog in-process (it changes rarely) to keep search latency
   and DB cost near zero.
3. Make the interface methods `async` and add `await` at the call sites in
   `lib/commerce.ts` / `lib/auth.ts` (mechanical, contained to those files).
4. Return the Postgres implementations from `createRepositories()` when
   `REPO_BACKEND=postgres`, set `DATABASE_URL`, redeploy.
5. Keep the signed-id format: existing cart/order ids in the wild must keep
   decoding, so the DB is a mirror/history, not a breaking replacement.
