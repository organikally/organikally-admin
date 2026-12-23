import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../src/api/httpError.ts';
import { errorMessage, fieldErrors, isConflict, isUnknownOutcome } from '../src/lib/errors.ts';

test('a sentence from the server is shown as it is', () => {
  const e = new HttpError(409, 'Refund of 50000 paise exceeds the refundable balance of 46900 paise');
  assert.equal(errorMessage(e), 'Refund of 50000 paise exceeds the refundable balance of 46900 paise');
});

test('a bare reason phrase becomes a sentence a person can act on', () => {
  assert.match(errorMessage(new HttpError(404, 'Not Found')), /no longer exists/);
  assert.match(errorMessage(new HttpError(500, 'Internal Server Error')), /server had a problem/);
  assert.match(errorMessage(new HttpError(403, 'Forbidden')), /role is not allowed/);
  assert.match(errorMessage(new HttpError(401, 'Not authenticated')), /session has expired/);
  assert.match(errorMessage(new HttpError(502, '')), /server had a problem/);
});

test('no answer at all reads as a connection problem, never "Network error: Failed to fetch"', () => {
  const offline = new HttpError(0, 'Network error: Failed to fetch', 'network');
  assert.match(errorMessage(offline), /could not reach the server/);
  assert.doesNotMatch(errorMessage(offline), /Failed to fetch/);
  assert.match(errorMessage(new HttpError(0, 'Timed out waiting for the server', 'timeout')), /too long/);
});

test('validation errors name the box, not the JSON path', () => {
  const e = new HttpError(422, [
    { loc: ['body', 'amount_paise'], msg: 'Input should be greater than 0', type: 'greater_than' },
    { loc: ['body', 'reason'], msg: 'String should have at most 300 characters', type: 'string_too_long' },
  ]);
  assert.equal(errorMessage(e), 'Amount: Input should be greater than 0; Reason: String should have at most 300 characters');
});

test('the business-settings 422 gives a headline and one line per box', () => {
  const e = new HttpError(422, { message: 'Some details are not valid', errors: { gstin: 'The GSTIN starts with 07', pincode: 'Pincode must be 6 digits' } });
  assert.equal(errorMessage(e), 'Some details are not valid. GSTIN: The GSTIN starts with 07; Pincode: Pincode must be 6 digits');
  assert.deepEqual(fieldErrors(e), { gstin: 'The GSTIN starts with 07', pincode: 'Pincode must be 6 digits' });
  assert.deepEqual(fieldErrors(new HttpError(409, 'x')), {});
  assert.deepEqual(fieldErrors(new Error('x')), {});
});

test('plain errors and strange values still give a sentence', () => {
  assert.equal(errorMessage(new Error('Pick a warehouse')), 'Pick a warehouse');
  assert.equal(errorMessage(undefined), 'Something unexpected went wrong.');
  assert.equal(errorMessage('boom'), 'Something unexpected went wrong.');
});

test('conflicts and unknown outcomes are told apart', () => {
  assert.equal(isConflict(new HttpError(409, 'x')), true);
  assert.equal(isConflict(new HttpError(422, 'x')), false);
  assert.equal(isUnknownOutcome(new HttpError(0, 'x', 'network')), true);
  assert.equal(isUnknownOutcome(new HttpError(502, 'x')), true);
  assert.equal(isUnknownOutcome(new HttpError(409, 'x')), false);
});
