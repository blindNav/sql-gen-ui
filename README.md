# sql-gen-ui

Light chat UI of the sql-gen Text-to-SQL chatbot. Vite + TypeScript, no framework. One runtime dependency:
[`oidc-client-ts`](https://github.com/authts/oidc-client-ts) for the Keycloak sign-in.

```
browser ── sign-in (authorization code + PKCE S256) ──► Keycloak realm "sqlgen"   (../sql-gen-keycloak, :8180)
   │
   └── POST /api/chat, Authorization: Bearer <access token> ──► Vite proxy (:5173) ──► sql-gen API (:8080)
```

## Run

Start order: PostgreSQL → Keycloak → API → UI.

```bash
cd ../sql-gen-keycloak && ./kc.sh up
```

```bash
cd ../sql-gen && ./run.sh
```

```bash
npm install && npm run dev
```

Open http://localhost:5173 and sign in as a realm user (e.g. `bao.tran` = SALE, `minh.bui` = BUSINESS_MANAGEMENT)
with `SQLGEN_TEST_PASSWORD` of `../sql-gen-keycloak/.env`. `an.nguyen` (ADMIN) can sign in but the API refuses
chatbot questions for that role (403).

| Command | |
|---|---|
| `npm run dev` | dev server on http://localhost:5173 (fixed port: it is the registered redirect URI) |
| `npm run build` | type check + production build into `dist/` |
| `npm run preview` | serves `dist/` on the same port, with the same `/api` proxy |
| `npm run typecheck` | type check only |

## Settings

Defaults fit the dev realm and the API of `./run.sh`. To change one, copy `.env.example` to `.env.local`.

| Variable | Default | |
|---|---|---|
| `VITE_OIDC_AUTHORITY` | `http://localhost:8180/realms/sqlgen` | the realm issuer; same value as `OIDC_ISSUER_URI` of the API |
| `VITE_OIDC_CLIENT_ID` | `sql-gen-ui` | public client of the realm |
| `VITE_OIDC_REDIRECT_URI` | page origin + `/` | must equal a redirect URI of the client in `realm/sqlgen-realm.json` |
| `SQLGEN_API_URL` | `http://localhost:8080` | target of the `/api` proxy (dev / preview server only) |

Open the page as `http://localhost:5173`, not `127.0.0.1`: the redirect URI is compared byte for byte.

## Security notes

- The page never sees a password: the user signs in on Keycloak's page.
- Access, refresh and ID tokens are kept in memory only (`InMemoryWebStorage`); only the PKCE state of a running
  sign-in is in `sessionStorage`. After a reload, "Sign in" returns at once while the Keycloak session lasts.
- The access token lives 5 minutes; it is renewed with the refresh token, and a 401 is retried once with a renewed
  token.
- Content-Security-Policy (meta tag): `'self'` plus the Keycloak origin in `connect-src`; no inline script or style,
  no frames. Everything from the server is written with `textContent`.
- The UI shows no role: the API reads the role from its database on every request, not from the token.
- `/api` goes through the Vite proxy, so the API needs no CORS rule. A deployment needs a reverse proxy that serves
  `dist/` and forwards `/api` the same way, a redirect URI and web origin for that host in the realm, and HTTPS.
