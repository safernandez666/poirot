"use client";

// Polyfill crypto.randomUUID for plain HTTP (non-localhost).
// Keycloak-js uses it for state/nonce generation but it's only
// available in secure contexts (HTTPS or localhost).
if (
  typeof globalThis.crypto !== "undefined" &&
  typeof globalThis.crypto.randomUUID === "undefined" &&
  typeof globalThis.crypto.getRandomValues !== "undefined"
) {
  globalThis.crypto.randomUUID = () =>
    "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
      (
        +c ^
        (globalThis.crypto.getRandomValues(new Uint8Array(1))[0] &
          (15 >> (+c / 4)))
      ).toString(16)
    ) as `${string}-${string}-${string}-${string}-${string}`;
}

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { createKeycloak, getKeycloak } from "@/lib/keycloak";
import { Shield } from "lucide-react";

// ── Types ────────────────────────────────────────────────────────────────────

interface AuthUser {
  name: string;
  email: string;
  roles: string[];
}

type Role = "admin" | "analyst" | "viewer";

interface AuthContextType {
  authenticated: boolean;
  authEnabled: boolean;
  user: AuthUser | null;
  role: Role;
  isAdmin: boolean;
  isAnalyst: boolean;
  logout: () => void;
}

function resolveRole(roles: string[]): Role {
  if (roles.includes("admin")) return "admin";
  if (roles.includes("analyst")) return "analyst";
  return "viewer";
}

// ── Context ──────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextType>({
  authenticated: false,
  authEnabled: false,
  user: null,
  role: "viewer",
  isAdmin: false,
  isAnalyst: false,
  logout: () => {},
});

export const useAuth = () => useContext(AuthContext);

// ── Loading screen ───────────────────────────────────────────────────────────

function AuthLoadingScreen() {
  return (
    <div className="flex h-screen w-screen items-center justify-center bg-cyber-black">
      <div className="flex flex-col items-center gap-4">
        <div className="relative flex items-center justify-center w-16 h-16">
          <div className="absolute inset-0 rounded-2xl bg-cyber-cyan/20 blur-xl animate-pulse" />
          <div className="relative flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-cyber-cyan/20 to-cyan-600/10 border border-cyber-cyan/30">
            <Shield className="h-8 w-8 text-cyber-cyan animate-pulse" />
          </div>
        </div>
        <div className="text-sm text-muted-foreground">Authenticating...</div>
      </div>
    </div>
  );
}

// ── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [authEnabled, setAuthEnabled] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    let mounted = true;

    async function init() {
      let isAuthRequired = false;

      try {
        // 1. Fetch auth config from backend
        const res = await fetch("/api/auth/config");
        if (!res.ok) throw new Error("Failed to fetch auth config");
        const config = await res.json();

        if (!mounted) return;

        // 2. If auth is disabled, skip Keycloak
        if (!config.auth_enabled) {
          setAuthEnabled(false);
          setAuthenticated(true);
          setUser({ name: "admin", email: "", roles: ["admin"] });
          setLoading(false);
          return;
        }

        isAuthRequired = true;
        setAuthEnabled(true);

        // 3. Initialize Keycloak
        const kc = createKeycloak(
          config.keycloak_url,
          config.keycloak_realm,
          config.keycloak_client_id
        );

        const isAuth = await kc.init({
          onLoad: "login-required",
          checkLoginIframe: false,
          pkceMethod: window.crypto?.subtle ? "S256" : false,
        });

        if (!mounted) return;

        // If not authenticated after init, force redirect to Keycloak login
        if (!isAuth) {
          kc.login();
          return;
        }

        if (isAuth && kc.tokenParsed) {
          setAuthenticated(true);
          setUser({
            name: kc.tokenParsed.preferred_username ?? "",
            email: kc.tokenParsed.email ?? "",
            roles: kc.tokenParsed.realm_access?.roles ?? [],
          });

          // Periodic token refresh (every 60s)
          const refreshInterval = setInterval(() => {
            kc.updateToken(30).catch(() => kc.login());
          }, 60000);

          // Cleanup on unmount
          return () => clearInterval(refreshInterval);
        }
      } catch (err) {
        console.error("Auth initialization failed:", err);
        if (!mounted) return;
        if (isAuthRequired) {
          // Auth is required but Keycloak failed — do NOT allow access
          setAuthenticated(false);
          setAuthEnabled(true);
        } else {
          // Could not determine auth config — allow access as fallback
          setAuthenticated(true);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    init();

    return () => {
      mounted = false;
    };
  }, []);

  const logout = useCallback(() => {
    const kc = getKeycloak();
    if (kc?.authenticated) {
      kc.logout({ redirectUri: window.location.origin });
    }
  }, []);

  if (loading) {
    return <AuthLoadingScreen />;
  }

  // Auth is required but user is not authenticated — show error with retry
  if (authEnabled && !authenticated) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-cyber-black">
        <div className="flex flex-col items-center gap-4 max-w-md text-center">
          <div className="relative flex items-center justify-center w-16 h-16">
            <div className="absolute inset-0 rounded-2xl bg-red-500/20 blur-xl" />
            <div className="relative flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-red-500/20 to-red-600/10 border border-red-500/30">
              <Shield className="h-8 w-8 text-red-400" />
            </div>
          </div>
          <div className="text-sm text-muted-foreground">
            Authentication required but could not connect to the identity provider.
          </div>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 text-sm rounded-lg bg-cyber-cyan/20 text-cyber-cyan border border-cyber-cyan/30 hover:bg-cyber-cyan/30 transition-colors"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const role = resolveRole(user?.roles ?? []);
  const isAdmin = role === "admin";
  const isAnalyst = role === "admin" || role === "analyst";

  return (
    <AuthContext.Provider value={{ authenticated, authEnabled, user, role, isAdmin, isAnalyst, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
