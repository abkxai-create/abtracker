import test from 'node:test';
import assert from 'node:assert/strict';
import { formatFirebaseAuthError } from '../src/utils/authErrors';

test('formats auth/unauthorized-domain with exact hostname and Firebase Console instruction', () => {
  const formatted = formatFirebaseAuthError(
    { code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' },
    'preview-app.e2b.app'
  );

  assert.equal(formatted.code, 'auth/unauthorized-domain');
  assert.equal(formatted.hostname, 'preview-app.e2b.app');
  assert.match(formatted.message, /preview-app\.e2b\.app/);
  assert.match(formatted.nextStep ?? '', /Firebase Console → Authentication → Settings → Authorized domains/);
  assert.match(formatted.nextStep ?? '', /preview-app\.e2b\.app/);
});

test('formats auth/popup-blocked clearly', () => {
  const formatted = formatFirebaseAuthError({ code: 'auth/popup-blocked' });
  assert.equal(formatted.code, 'auth/popup-blocked');
  assert.match(formatted.title, /Popup Blocked/i);
  assert.match(formatted.nextStep ?? '', /Allow popups/i);
});

test('formats auth/popup-closed-by-user as non-destructive info notice', () => {
  const formatted = formatFirebaseAuthError({ code: 'auth/popup-closed-by-user' });
  assert.equal(formatted.isInfo, true);
  assert.match(formatted.message, /closed before authentication finished/i);
});

test('formats auth/operation-not-allowed for disabled Google provider', () => {
  const formatted = formatFirebaseAuthError({ code: 'auth/operation-not-allowed' });
  assert.equal(formatted.code, 'auth/operation-not-allowed');
  assert.match(formatted.nextStep ?? '', /Sign-in method/i);
});

test('formats auth/network-request-failed clearly', () => {
  const formatted = formatFirebaseAuthError({ code: 'auth/network-request-failed' });
  assert.equal(formatted.code, 'auth/network-request-failed');
  assert.match(formatted.title, /Network Connection/i);
});

test('formats Firestore permission-denied cleanly without exposing internal stack traces', () => {
  const formatted = formatFirebaseAuthError({
    code: 'permission-denied',
    message: 'Missing or insufficient permissions at projects/foo/databases/bar',
  });
  assert.equal(formatted.code, 'permission-denied');
  assert.doesNotMatch(formatted.message, /projects\/foo/);
  assert.match(formatted.nextStep ?? '', /Firestore security rules/i);
});
