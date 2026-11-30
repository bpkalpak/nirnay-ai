import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server/app.js';
import { parseUploadedDocument } from '../server/utils/documentParser.js';
import { exportTasksToCsv, exportTasksToIcs } from '../src/services/api.js';
import type { ActionTask } from '../src/types/nirnay.js';

describe('Production API and export regressions', () => {
  const original = { ...process.env };
  afterEach(() => { process.env = { ...original }; });

  it('refuses incomplete production Supabase configuration', () => {
    process.env.NODE_ENV = 'production';
    for (const name of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SECRET_KEY']) delete process.env[name];
    assert.throws(createApp, /Configure SUPABASE/);
  });

  it('serves anonymous health and requires bearer authentication on protected routes', async () => {
    Object.assign(process.env, { NODE_ENV: 'production', SUPABASE_URL: 'http://localhost:1',
      SUPABASE_ANON_KEY: 'public-test-placeholder', SUPABASE_SECRET_KEY: 'server-test-placeholder' });
    const server = createApp().listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      assert.ok(address && typeof address === 'object');
      const url = 'http://127.0.0.1:' + address.port + '/api';
      assert.equal((await fetch(url + '/health')).status, 200);
      for (const [method, route] of [
        ['GET','/workspace'], ['GET','/dashboard'], ['PATCH','/profile'], ['POST','/documents/upload'],
        ['DELETE','/documents/id'], ['POST','/decisions'], ['POST','/decisions/id/approve'],
        ['POST','/decisions/id/run'], ['POST','/decisions/id/retry'], ['GET','/decisions/id/events?token=dummy'],
        ['POST','/tasks'], ['PATCH','/tasks/id'], ['DELETE','/tasks/id'], ['GET','/export'], ['GET','/audit-logs'],
      ]) assert.equal((await fetch(url + route, { method })).status, 401, method + ' ' + route);
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  it('checks file extensions, PDF headers and binary text', async () => {
    for (const [originalname, mimetype, content] of [
      ['notes.bin','text/plain','hello'], ['notes.pdf','application/pdf','hello'], ['notes.txt','text/plain','a\0b'],
    ]) {
      const buffer = Buffer.from(content);
      await assert.rejects(parseUploadedDocument({ originalname, mimetype, buffer, size: buffer.length }));
    }
  });

  it('exports spreadsheet-safe cells and one-day calendar entries', () => {
    const task = { id:'one', dueDate:'2026-11-30', title:'=test', description:'line1\rline2',
      decisionTitle:'test', phase:'plan', priority:'low', assignee:'owner', dependencies:[] } as unknown as ActionTask;
    assert.ok(exportTasksToCsv([task]).includes(`"'=test"`));
    const calendar = exportTasksToIcs([task]);
    assert.ok(calendar.includes('DTSTART;VALUE=DATE:20261130'));
    assert.ok(!calendar.includes('DTEND'));
    assert.ok(calendar.includes('line1\\nline2'));
  });
});
