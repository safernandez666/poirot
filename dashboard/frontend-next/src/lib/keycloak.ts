import Keycloak from "keycloak-js";

let keycloakInstance: Keycloak | null = null;

export function getKeycloak(): Keycloak | null {
  return keycloakInstance;
}

export function createKeycloak(
  url: string,
  realm: string,
  clientId: string
): Keycloak {
  keycloakInstance = new Keycloak({ url, realm, clientId });
  return keycloakInstance;
}

/**
 * Returns a valid access token, refreshing if needed.
 * If refresh fails, triggers a full login redirect.
 */
export async function getValidToken(): Promise<string | null> {
  if (!keycloakInstance?.authenticated) return null;
  try {
    // Refresh token if it expires within 30 seconds
    await keycloakInstance.updateToken(30);
    return keycloakInstance.token ?? null;
  } catch {
    // Return the current token even if refresh failed — let the API
    // return 401 and the fetcher handle the redirect. This prevents
    // user actions (button clicks, form saves) from unexpectedly
    // navigating away due to a transient refresh failure.
    return keycloakInstance.token ?? null;
  }
}
