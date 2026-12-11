export interface FormattedAuthError {
  code: string;
  title: string;
  message: string;
  nextStep?: string;
  hostname?: string;
  isInfo?: boolean;
}

export function getCurrentHostname(): string {
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return window.location.hostname;
  }
  return '';
}

function extractErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const codeMatch = msg.match(/\b((?:auth|firestore)\/[a-z0-9-]+)\b/i) || msg.match(/\b(permission-denied|unavailable|failed-precondition)\b/i);
  return codeMatch ? codeMatch[1].toLowerCase() : 'auth/unknown';
}

function extractRawMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error && typeof (error as { message?: unknown }).message === 'string') {
    return (error as { message: string }).message;
  }
  return String(error ?? '');
}

export function formatFirebaseAuthError(error: unknown, hostname = getCurrentHostname()): FormattedAuthError {
  const code = extractErrorCode(error);
  const rawMessage = extractRawMessage(error);
  const lowerMessage = rawMessage.toLowerCase();

  if (code === 'auth/unauthorized-domain' || lowerMessage.includes('unauthorized-domain')) {
    const hostLabel = hostname || 'this preview hostname';
    return {
      code: 'auth/unauthorized-domain',
      title: 'Domain Not Authorized for Google Sign-In',
      message: `Firebase Authentication blocked sign-in because "${hostLabel}" is not on this project's authorized domains list.`,
      nextStep: `Open Firebase Console → Authentication → Settings → Authorized domains and add "${hostLabel}". Code changes alone cannot authorize a Firebase domain.`,
      hostname: hostLabel,
    };
  }

  if (code === 'auth/popup-blocked' || lowerMessage.includes('popup-blocked')) {
    return {
      code: 'auth/popup-blocked',
      title: 'Sign-In Popup Blocked',
      message: 'Your browser blocked the Google sign-in popup window.',
      nextStep: 'Allow popups for this site in your browser settings or address bar, then click Continue with Google again.',
    };
  }

  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    lowerMessage.includes('popup-closed-by-user')
  ) {
    return {
      code,
      title: 'Sign-In Window Closed',
      message: 'The Google sign-in window was closed before authentication finished.',
      nextStep: 'Click Continue with Google whenever you are ready to sign in.',
      isInfo: true,
    };
  }

  if (code === 'auth/operation-not-allowed' || lowerMessage.includes('operation-not-allowed')) {
    return {
      code: 'auth/operation-not-allowed',
      title: 'Google Sign-In Provider Disabled',
      message: 'Google sign-in is not currently enabled in Firebase Authentication for this project.',
      nextStep: 'Enable the Google sign-in provider and verify the OAuth support email in Firebase Console → Authentication → Sign-in method.',
    };
  }

  if (
    code === 'auth/network-request-failed' ||
    lowerMessage.includes('network-request-failed') ||
    lowerMessage.includes('client is offline')
  ) {
    return {
      code: 'auth/network-request-failed',
      title: 'Network Connection Error',
      message: 'Unable to reach Google or Firebase authentication services.',
      nextStep: 'Check your internet connection, VPN, or browser extensions blocking third-party requests, then try again.',
    };
  }

  if (code === 'auth/user-disabled') {
    return {
      code: 'auth/user-disabled',
      title: 'Account Disabled',
      message: 'This Google account has been disabled in Firebase Authentication.',
      nextStep: 'Contact your system administrator to restore access.',
    };
  }

  if (code === 'auth/account-exists-with-different-credential') {
    return {
      code: 'auth/account-exists-with-different-credential',
      title: 'Account Credential Mismatch',
      message: 'An account with this email address already exists using a different sign-in provider.',
      nextStep: 'Sign in using the original authentication provider linked to this email.',
    };
  }

  if (code === 'auth/too-many-requests') {
    return {
      code: 'auth/too-many-requests',
      title: 'Too Many Attempts',
      message: 'Sign-in attempts were temporarily throttled due to repeated requests.',
      nextStep: 'Wait a moment and try signing in again.',
    };
  }

  if (code === 'auth/invalid-api-key' || code === 'auth/app-not-authorized') {
    return {
      code,
      title: 'Firebase Configuration Error',
      message: 'The Firebase Web App configuration or OAuth client setup was rejected by Firebase.',
      nextStep: 'Verify that the Web App API key and OAuth client ID in Firebase Console match this deployment.',
    };
  }

  if (code === 'permission-denied' || lowerMessage.includes('missing or insufficient permissions')) {
    return {
      code: 'permission-denied',
      title: 'Profile Access Denied',
      message: 'Google sign-in succeeded, but Cloud Firestore denied access while loading your user profile.',
      nextStep: 'Confirm Firestore security rules allow signed-in users to read and register their own user document.',
    };
  }

  if (code === 'unavailable' || lowerMessage.includes('failed to get document because the client is offline')) {
    return {
      code: 'unavailable',
      title: 'Database Temporarily Unavailable',
      message: 'Could not connect to Cloud Firestore to verify your account approval status.',
      nextStep: 'Check your network connection and click Retry Verification.',
    };
  }

  return {
    code,
    title: 'Sign-In Could Not Be Completed',
    message: 'Google sign-in failed unexpectedly. Please try again.',
    nextStep: 'If the problem persists, verify the preview hostname is authorized in Firebase Console and popups are enabled.',
  };
}
