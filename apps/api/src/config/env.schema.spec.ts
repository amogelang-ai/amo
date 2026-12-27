import { validateEnv } from './env.schema';

describe('validateEnv', () => {
  it('applies defaults and parses a valid environment', () => {
    const parsed = validateEnv({
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
    });

    expect(parsed).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
      REDIS_URL: 'redis://localhost:6379',
    });
  });

  it('rejects missing or non-PostgreSQL DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ DATABASE_URL: 'mysql://localhost:3306/app' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('rejects out-of-range ports', () => {
    expect(() =>
      validateEnv({
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/amogelang',
        PORT: '70000',
      }),
    ).toThrow(/PORT/);
  });
});
