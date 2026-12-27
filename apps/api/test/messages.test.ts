import assert from 'node:assert/strict';
import test from 'node:test';
import { localizeMessage, wantsEnglish } from '../src/messages.js';

test('error messages stay Indonesian without English header', () => {
  assert.equal(localizeMessage('Event tidak ditemukan', 'id'), 'Event tidak ditemukan');
  assert.equal(wantsEnglish(undefined), false);
});

test('error messages localize for English header', () => {
  assert.equal(localizeMessage('Event tidak ditemukan', 'en-US,en;q=0.9'), 'Event not found');
  assert.equal(
    localizeMessage('Input tidak valid: map_url: URL peta tidak valid', 'en'),
    'Invalid input: map_url: Invalid map URL',
  );
  assert.equal(
    localizeMessage('Ukuran permintaan terlalu besar (maks 2 MB)', 'en'),
    'Request is too large (max 2 MB)',
  );
});
