import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { mapErrorDetails } from './mapDiagnostics.js';

test('reports map errors without exposing resource paths or query parameters', () => {
  const error = {
    message: 'AJAXError: Forbidden (403): https://tiles.openfreemap.org/private/path?key=secret',
    url: 'https://tiles.openfreemap.org/private/path?key=secret'
  };
  assert.equal(mapErrorDetails(error), 'AJAXError: Forbidden (403): [resource] (provider: tiles.openfreemap.org)');
  assert.equal(mapErrorDetails(new Error('Failed to fetch https://unknown.example/path?token=secret')), 'Failed to fetch [resource]');
});

test('reports initialization errors and handles missing details', () => {
  assert.equal(mapErrorDetails(new Error('WebGL unavailable')), 'WebGL unavailable');
  assert.equal(mapErrorDetails(null), 'Error details unavailable');
});
