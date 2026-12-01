import { defineConfig, loadEnv, type Plugin } from 'vite';

// Dev server of the chat UI.
// - http://localhost:5173 exactly: it is the redirect URI registered for client sql-gen-ui in the Keycloak realm
//   (sql-gen-keycloak/realm/sqlgen-realm.json), so the port is fixed (strictPort) and the host is "localhost".
// - /api is proxied to the sql-gen API (SQLGEN_API_URL, default http://localhost:8080): the page and the API share
//   one origin, so the API needs no CORS rule. The bearer token goes through the proxy unchanged.
// - The Keycloak origin is written into the Content-Security-Policy of index.html (connect-src), the only other
//   origin the page talks to (token endpoint; the login page itself is a full-page redirect).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const authority = env.VITE_OIDC_AUTHORITY || 'http://localhost:8180/realms/sqlgen';
  const apiUrl = env.SQLGEN_API_URL || 'http://localhost:8080';
  const proxy = {
    '/api': { target: apiUrl, changeOrigin: false, secure: true },
  };

  const csp: Plugin = {
    name: 'csp-keycloak-origin',
    transformIndexHtml(html) {
      return html.replace('__OIDC_ORIGIN__', new URL(authority).origin);
    },
  };

  return {
    plugins: [csp],
    server: { host: 'localhost', port: 5173, strictPort: true, proxy },
    preview: { host: 'localhost', port: 5173, strictPort: true, proxy },
    build: { target: 'es2022', sourcemap: false },
  };
});
