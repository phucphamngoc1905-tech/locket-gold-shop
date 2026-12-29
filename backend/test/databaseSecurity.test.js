import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPoolConfig } from '../src/db.js';

test('remote PostgreSQL connections verify TLS certificates', () => {
  const config = buildPoolConfig('postgresql://user:pass@db.example.com:5432/shop?sslmode=require');

  assert.deepEqual(config.ssl, { rejectUnauthorized: true });
  assert.equal(new URL(config.connectionString).searchParams.has('sslmode'), false);
});

test('remote PostgreSQL connections reject explicit TLS downgrade modes', () => {
  assert.throws(
    () => buildPoolConfig('postgresql://user:pass@db.example.com:5432/shop?sslmode=disable'),
    /phải xác minh chứng chỉ TLS/
  );
});

test('only loopback hosts are treated as local PostgreSQL', () => {
  assert.equal(buildPoolConfig('postgresql://user:pass@localhost:5432/shop').ssl, undefined);
  assert.deepEqual(
    buildPoolConfig('postgresql://user:pass@localhost.example.com:5432/shop').ssl,
    { rejectUnauthorized: true }
  );
});

