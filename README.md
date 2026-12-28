# Amogelang

Multi-tenant AI receptionist and booking orchestration platform. See [docs/README.md](./docs/README.md) for architecture docs and [docs/roadmap.md](./docs/roadmap.md) for the milestone roadmap.

## Local Setup (M0)

1. **Copy environment variables:**
   ```bash
   cp .env.example .env
   ```

2. **Start PostgreSQL (`pgvector`) and Redis:**
   ```bash
   docker compose up -d
   ```

3. **Install dependencies:**
   ```bash
   npm install
   ```

4. **Run database migrations:**
   ```bash
   npm run db:migrate
   ```

5. **Start the NestJS API natively:**
   ```bash
   npm run dev:api
   ```

   Verify health check:
   ```bash
   curl http://localhost:3000/health
   ```

## Useful Scripts

- `npm run check` — run typecheck, unit tests, and build (run from `apps/api`)
- `npm run check:all` — run `check` plus end-to-end API tests (run from `apps/api`)
- `npm run build` — compile workspace packages
- `npm run typecheck` — run TypeScript typechecking
- `npm run test` — run unit tests
- `npm run test:e2e` — run end-to-end API tests
- `npm run db:generate` — generate Drizzle SQL migrations from `apps/api/src/database/schema/`
- `npm run db:migrate` — apply Drizzle migrations to `DATABASE_URL`
- `npm run db:verify-rls:docker` — recommended local/dev RLS & security check; spins up an isolated `pgvector` container, runs migrations, executes `test/rls-integration.e2e-spec.ts` (dual-role Jest suite), and removes the container (run from `apps/api`)
- `npm run db:verify-rls` — CI/pre-configured DB RLS & security check; runs `test/rls-integration.e2e-spec.ts` and expects `ADMIN_DATABASE_URL` and `RUNTIME_DATABASE_URL` (with `app_runtime` credentials already configured) to be set (run from `apps/api`)