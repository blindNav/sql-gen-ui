// Keycloak sign-in: OpenID Connect authorization code flow with PKCE (S256) for the public client sql-gen-ui.
// - The user signs in on Keycloak's own page; this page never sees a password.
// - Tokens (access, refresh, id) are kept in memory only (InMemoryWebStorage): never in localStorage or
//   sessionStorage, gone on reload. Only the short-lived PKCE state of a running sign-in is in sessionStorage, because
//   it must survive the redirect to Keycloak and back.
// - The access token lives 5 minutes (realm setting); it is renewed with the refresh token before it expires.
// - The API trusts nothing in the token but its signature, issuer, audience, expiry and subject: the role is read
//   from the database on every request, so the UI shows no role.
import { InMemoryWebStorage, User, UserManager, WebStorageStateStore } from 'oidc-client-ts';

export const authority: string = import.meta.env.VITE_OIDC_AUTHORITY || 'http://localhost:8180/realms/sqlgen';
const clientId: string = import.meta.env.VITE_OIDC_CLIENT_ID || 'sql-gen-ui';
// Must equal a redirect URI of the client in the realm file, byte for byte.
const redirectUri: string = import.meta.env.VITE_OIDC_REDIRECT_URI || `${window.location.origin}/`;

const manager = new UserManager({
  authority,
  client_id: clientId,
  redirect_uri: redirectUri,
  post_logout_redirect_uri: redirectUri,
  response_type: 'code',
  scope: 'openid profile',
  userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
  stateStore: new WebStorageStateStore({ store: window.sessionStorage, prefix: 'sqlgen-ui.' }),
  automaticSilentRenew: true,
  // No check-session iframe: the page loads no frame (CSP default-src 'none').
  monitorSession: false,
  loadUserInfo: false,
});

/** The realm name, for display. */
export function realmName(): string {
  return authority.replace(/\/+$/, '').split('/').pop() ?? authority;
}

/** Thrown when Keycloak sent the user back with an error (e.g. access_denied) or the callback is invalid. */
export class SignInError extends Error {}

/**
 * Finishes a sign-in when the page is Keycloak's redirect back (?code=...&state=... or ?error=...), and removes those
 * parameters from the address bar. Returns the signed-in user, or null when nobody is signed in on this page.
 */
export async function completeSignIn(): Promise<User | null> {
  const params = new URLSearchParams(window.location.search);
  const isCallback = params.has('state') && (params.has('code') || params.has('error'));
  if (!isCallback) {
    return manager.getUser();
  }
  try {
    return await manager.signinRedirectCallback();
  } catch (error) {
    // The text of an error=... answer is Keycloak's; it is shown with textContent only.
    throw new SignInError(error instanceof Error ? error.message : 'Sign-in failed');
  } finally {
    window.history.replaceState(null, '', window.location.pathname);
  }
}

/** Redirects to Keycloak's login page. */
export function signIn(): Promise<void> {
  return manager.signinRedirect();
}

/** Ends the Keycloak session (front-channel logout) and comes back to this page signed out. */
export async function signOut(): Promise<void> {
  const user = await manager.getUser();
  await manager.removeUser();
  if (user?.id_token) {
    await manager.signoutRedirect({ id_token_hint: user.id_token });
  } else {
    window.location.assign(redirectUri);
  }
}

/** A valid access token: the current one, else one renewed with the refresh token; null when that fails. */
export async function accessToken(forceRenew = false): Promise<string | null> {
  let user = await manager.getUser();
  if (user && !forceRenew && !user.expired) {
    return user.access_token;
  }
  if (!user?.refresh_token) {
    return null;
  }
  try {
    user = await manager.signinSilent();
    return user?.access_token ?? null;
  } catch {
    await manager.removeUser();
    return null;
  }
}

/** The name to show for the signed-in user (never used for authorization). */
export function displayName(user: User): string {
  const profile = user.profile;
  return String(profile.preferred_username ?? profile.name ?? profile.sub);
}

/** Called when the session can no longer be renewed (refresh token expired or revoked). */
export function onSessionEnded(listener: () => void): void {
  manager.events.addSilentRenewError(() => listener());
  manager.events.addAccessTokenExpired(async () => {
    if ((await accessToken()) === null) {
      listener();
    }
  });
}
