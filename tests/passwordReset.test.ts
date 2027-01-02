import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ResetPasswordDialog } from '../src/components/users/ResetPasswordDialog.tsx';
import { ToastProvider } from '../src/components/ui/Toast.tsx';
import { can } from '../src/auth/rbac.ts';
import { auditEventLabel } from '../src/lib/audit.ts';
import { passwordProblem } from '../src/lib/passwordReset.ts';
import type { User } from '../src/api/types.ts';

const rep: User = { id: 'u1', name: 'Asha', email: 'asha@example.in', role: 'fsr', territory_ids: [], status: 'active', tenant_id: 't', created_at: '', updated_at: '' };

const dialog = (user: User, isSelf = false) =>
  renderToStaticMarkup(
    createElement(ToastProvider, null, createElement(ResetPasswordDialog, { user, isSelf, onClose: () => {}, onSelfReset: () => {} })),
  );

test('only a super admin is offered the reset', () => {
  assert.equal(can('super_admin', 'manage_admins'), true);
  assert.equal(can('admin', 'manage_admins'), false);
});

test('a typed password keeps to the same limits as the server', () => {
  assert.equal(passwordProblem('1234567'), 'Use at least 8 characters.');
  assert.equal(passwordProblem('12345678'), null);
  assert.equal(passwordProblem('x'.repeat(73)), 'Use 72 characters or fewer.');
});

test('for someone else the password is made up unless you choose to type it', () => {
  const html = dialog(rep);
  assert.match(html, /Make a password for me/);
  assert.match(html, /signed out on every device/);
  assert.doesNotMatch(html, /aria-label="New password"/);
  assert.doesNotMatch(html, /disabled\. They still cannot/);
  assert.match(dialog({ ...rep, status: 'disabled' }), /This account is disabled/);
});

test('for your own account you type it', () => {
  const html = dialog(rep, true);
  assert.match(html, /aria-label="New password"/);
  assert.doesNotMatch(html, /Make a password for me/);
});

test('the audit log names the reset in words', () => {
  assert.equal(auditEventLabel('user.password_reset'), 'Staff member: password reset');
});
