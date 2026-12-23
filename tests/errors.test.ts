import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HttpError } from '../src/api/httpError.ts';
import { errorMessage, fieldErrors, isAmountChanged, isConflict, isUnknownOutcome } from '../src/lib/errors.ts';

test('a sentence from the server is shown as it is, with amounts in rupees', () => {
  assert.equal(errorMessage(new HttpError(409, 'This order is confirmed, so it cannot be marked delivered.')), 'This order is confirmed, so it cannot be marked delivered.');
  const e = new HttpError(409, 'Refund of 50000 paise exceeds the refundable balance of 46900 paise');
  assert.equal(errorMessage(e), 'Refund of ₹500.00 exceeds the refundable balance of ₹469.00');
});

test('the "amount changed" refusal names both amounts in rupees and is recognised', () => {
  const e = new HttpError(
    409,
    'The amount changed since you confirmed it: you confirmed 46900 paise, but the refund would now be 40000 paise. Reload the order and check it before refunding.',
  );
  assert.match(errorMessage(e), /you confirmed ₹469\.00, but the refund would now be ₹400\.00/);
  assert.equal(isAmountChanged(e), true);
  assert.equal(isAmountChanged(new HttpError(409, 'Order is not cancellable')), false);
});

test('a refund 502 says what to do next, by the server\'s outcome', () => {
  const rejected = new HttpError(502, 'Refund rejected by Razorpay: BAD_REQUEST_ERROR', 'http', 'rejected');
  assert.match(errorMessage(rejected), /^Refund rejected by Razorpay: BAD_REQUEST_ERROR\. Nothing was refunded\./);
  const unknown = new HttpError(
    502,
    'Refund could not be confirmed with Razorpay; it is recorded as pending and retrying is safe',
    'http',
    'unknown',
  );
  assert.match(errorMessage(unknown), /retrying is safe\. The refund may still have gone through\. Do not start another one/);
  // no outcome (an older server, or any other error): the sentence alone
  assert.equal(errorMessage(new HttpError(502, 'Refund rejected by Razorpay: x')), 'Refund rejected by Razorpay: x');
});

test('the server\'s numeric bounds read as a sentence, money in rupees', () => {
  const e = new HttpError(422, [
    { loc: ['body', 'payment_ttl_min'], msg: 'Value error, must be between 1 and 10080', type: 'value_error' },
    { loc: ['body', 'flat_fee_paise'], msg: 'Value error, must be between 0 and 10000000', type: 'value_error' },
    { loc: ['body', 'serviceability_mode'], msg: "Input should be 'all', 'list' or 'prefix'", type: 'literal_error' },
  ]);
  assert.equal(
    errorMessage(e),
    "Payment window: must be between 1 and 10080; Flat shipping fee: must be between ₹0.00 and ₹1,00,000.00; Delivery area: Input should be 'all', 'list' or 'prefix'",
  );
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
