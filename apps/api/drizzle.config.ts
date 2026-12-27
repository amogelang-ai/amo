import { defineConfig } from 'drizzle-kit';

for (const envPath of ['../../.env', '.env']) {
  try {
    process.loadEnvFile(envPath);
  } catch {
    // Ignore missing optional env files when DATABASE_URL comes from the environment.
  }
}

export default defineConfig({
  schema: './src/database/schema/index.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/amogelang',
  },
});
