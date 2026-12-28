import fs from 'node:fs';
import path from 'node:path';

describe('Section 6 custom migration', () => {
  const drizzleDir = path.resolve(__dirname, '../../drizzle');

  it('includes FORCE RLS, CHECKs, partial unique indexes, HNSW, SECURITY DEFINER, and app_runtime grants', () => {
    const files = fs
      .readdirSync(drizzleDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const combinedSql = files
      .map((f) => fs.readFileSync(path.join(drizzleDir, f), 'utf8'))
      .join('\n');

    expect(combinedSql).toContain('CREATE ROLE app_runtime');
    expect(combinedSql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(combinedSql).toContain('FORCE ROW LEVEL SECURITY');
    expect(combinedSql).toContain('conversations_one_open_realtime_uidx');
    expect(combinedSql).toContain('USING hnsw (embedding vector_cosine_ops)');
    expect(combinedSql).toContain('SECURITY DEFINER');
    expect(combinedSql).toContain('resolve_channel_tenant');
    expect(combinedSql).toContain('resolve_calendar_watch_tenant');
    expect(combinedSql).toContain('TO app_runtime');
  });
});
