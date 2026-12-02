# OIDC server contract, as merged on `main` (input for `oidc-login-web` #92)

> Informe del agente Explore (solo lectura), guardado por el leader.

The OIDC server work is finished and merged in #91, #108 and #100. **None of it is used by the UI yet:** nothing in `apps/web/src` mentions oidc, auth-config or list-accounts. The `/app-login` route does not exist, and the Android app has no deep-link intent filter. Line numbers below are from the current `main`.

Key files:
- `apps/api/src/oidc/plugin.ts`: the endpoints
- `apps/api/src/oidc/errors.ts`: error mapping and landing URLs
- `packages/shared/src/schemas/auth.ts`: shared schema and codes
- `apps/api/src/auth.ts`: Better Auth (BA) config
- `apps/api/src/plugins/auth.ts`: Fastify-to-BA bridge and rate limit
- `apps/api/src/modules/auth-config/routes.ts`: public endpoint
- `apps/api/src/config.ts`: env vars
- `specs/oidc-link-app-api/design.md:97-136`: section "Contrato HTTP completo para #92", written for this feature

---

## 1. Endpoints

**Error format.** All `/api/auth/*` errors use BA's body `{ code?, message }`. There are two exceptions:
- A 429 on an OIDC endpoint comes from Fastify: `application/problem+json` `{ type, title, status: 429 }` with a `retry-after` header and no `code`.
- Invalid JSON gives a Fastify `problem+json` 400.

**Rate limit.** Each OIDC endpoint allows 20 requests per minute per IP (`request.ip`), with one counter per endpoint across all methods (`plugins/auth.ts:32,67-80`; `OIDC_PATHS` at `plugin.ts:30-36`). The global 300/min limit still applies.

**Without OIDC.** When OIDC is not configured, every `/oidc/*` route answers 404. When it is configured, these BA routes are disabled (`auth.ts:22-29,109`): `/sign-in/social`, `/link-social`, `/unlink-account`, `/get-access-token`, `/refresh-token`, `/account-info`. **The only way in is `/oidc/login`.**

### Summary

| Method and path | Auth | Input | Success | Errors |
|---|---|---|---|---|
| `GET /api/public/auth-config` | none | — | 200 `{ oidc: { name } \| null }` | old server: 404, treat as no OIDC |
| `GET /api/auth/oidc/login` | none (browser navigation) | `client=web` (default), or `client=app&code_challenge=…` | 302 to the IdP | 400 bad query; 302 with `provider_unavailable`; 429 |
| `GET /api/auth/callback/oidc` | from the IdP (internal) | — | 302 to `complete` | any 4xx/5xx becomes a 302 to `complete?error=provider_error` |
| `GET /api/auth/oidc/complete` | internal | `error`, `done` | 302 to the final page | see section 2 |
| `POST /api/auth/oidc/link` | web session cookie | none or `{}` | 200 `{ url }` | 400, 401, 403, 415, 429, 503 |
| `POST /api/auth/oidc/exchange` | none (app) | `{ code, codeVerifier }` | 200 `{ user: { id } }` + `set-auth-token` | 400, 403, 415, 429 |
| `GET /api/auth/list-accounts` | cookie or Bearer | — | BA's account list | — |

### `GET /api/public/auth-config`
`routes.ts:9-19`, schema `authConfigSchema` in `shared/src/schemas/auth.ts:7`.
- Public and `cache-control: no-store`.
- `oidc` is `null` when OIDC is off **or** the discovery has not loaded yet. In the second case it starts a refresh in the background and never waits, so the button appears once the IdP comes back, without a restart.
- `name` comes from `OIDC_PROVIDER_NAME` (default `SSO`), wired in `app.ts:270`.

### `GET /api/auth/oidc/login`
`plugin.ts:84-87,165-174`.
- Opened by navigation (`location.assign`), not by `fetch` or a `<form>` (CSP `form-action`, oidc-login-api design:108).
- Query is either `client=web` (the default) or `client=app&code_challenge=<^[A-Za-z0-9_-]{43}$>`. The method is always S256; `code_challenge_method` is ignored, so `plain` would be accepted and then fail at exchange.
- Any other client, or `app` without a valid challenge: 400 (BA validation JSON).
- Success: 302 to the IdP. It sets the signed cookie `oidc_flow` (10 min, `plugin.ts:38-39,139-140`) and BA's `state` cookie (5 min).
- If discovery is unavailable: 302 to that client's error page with `provider_unavailable` (`plugin.ts:168-170`).

### `GET /api/auth/callback/oidc`
- The IdP's `redirect_uri`; register `${BASE_URL}/api/auth/callback/oidc` there.
- BA core handles it. Callbacks run one at a time (`plugins/auth.ts:87`, `oidc/turn.ts`).
- Any 4xx/5xx is turned into a 302 to `/api/auth/oidc/complete?error=provider_error` (`plugins/auth.ts:89-90`).

### `GET /api/auth/oidc/complete`
`plugin.ts:201-233`. The UI never calls it; it is where the callback lands.
- Reads and expires `oidc_flow`. If the cookie is missing: `/login?oidc_error=flow_expired`, **for every client, including app and link** (`plugin.ts:211`; `errors.ts:38` defaults to `web`).
- `?error=` is translated with `toOidcErrorCode`.
- For `link` and `app` it checks the `done` proof. It needs a session, and for `web`/`app` that session must be newer than the flow start. Otherwise: `flow_expired`.

### `POST /api/auth/oidc/link`
`plugin.ts:176-199`.

| Response | When |
|---|---|
| 200 `{ url }` | Session cookie present, origin trusted, discovery ready |
| 400 `COOKIE_SESSION_REQUIRED` | Request has an `Authorization` header (the app cannot link) |
| 401 | No session (no `code`) |
| 403 | Untrusted or missing `Origin` with a cookie (BA check). Also `INVALID_CALLBACK_URL` if the body has an untrusted `callbackURL` |
| 415 | Body is not JSON |
| 429 | Rate limit |
| 503 `PROVIDER_UNAVAILABLE` | Discovery not ready |

- Send no body (and no content-type) or `{}`. Other keys are dropped, and a trusted `callbackURL` is ignored: the server always fixes the destination.
- After a 200, the client does `location.assign(url)`.
- Linking again is valid and answers 200 then `linked`. Do not block it in the UI (link-app design decision 6).

### `POST /api/auth/oidc/exchange`
`plugin.ts:89-92,235-259`.
- Body `{ code: string 1–256, codeVerifier: string 43–128 }`.
- Success: 200 `{ user: { id } }` and a **`set-auth-token`** header, which CORS exposes (`plugins/cors.ts:25`).
- 400 `INVALID_CODE`: unknown, expired (2 min), already used, wrong verifier, or the user was deleted. The code is consumed atomically, so a wrong verifier also burns it.
- A malformed body is a 400 that does **not** consume the code. A non-JSON content-type is 415.
- 403 `INVALID_ORIGIN`: untrusted `Origin`, checked before anything else. A missing `Origin` is allowed.
- 403 with no `code`: the user is disabled (session hook in `auth.ts:146-149`).
- 429: rate limit.

### `GET /api/auth/list-accounts`
Plain BA endpoint, unchanged; works with cookie or Bearer. It returns an array of accounts; `providerId: 'oidc'` means linked and `'credential'` is the password (tests: `apps/api/test/oidc-flow.test.ts:59-64,197-202`). After a change of issuer, the old `oidc` row is still listed.

---

## 2. Web login flow

The SPA does `location.assign('/api/auth/oidc/login')` (`client=web` is the default). There is **no** `authClient.signIn.social` (that route is disabled) and **no client-supplied callbackURL**. The server sets `callbackURL` and `errorCallbackURL` to `${BASE_URL}/api/auth/oidc/complete` (`plugin.ts:115-121`; `onAPIError.errorURL` in `auth.ts:112`). Every final destination is fixed by the server, so there is no open redirect.

Final landings (`errors.ts:26-39`):

| Flow | Success | Error |
|---|---|---|
| web | `${BASE_URL}/` | `/login?oidc_error=<code>` |
| link | `/settings?oidc=linked` | `/settings?oidc_error=<code>` |
| app | `/app-login#code=<code>` (fragment) | `/app-login#error=<code>` (fragment) |
| any flow without the `oidc_flow` cookie | — | `/login?oidc_error=flow_expired` |

- The query param is `oidc_error`; its value is always one of `OIDC_ERROR_CODES`. There is never an `error_description`.
- Unknown values must be handled anyway, because anyone can craft a link.
- In dev with Vite, `BASE_URL` must be the Vite URL (oidc-login-api design:110).
- The production API serves `index.html` for any non-API GET (`app.ts:303-309`), so `/login`, `/settings` and `/app-login` must be SPA routes.

---

## 3. `OIDC_ERROR_CODES`

Defined in `packages/shared/src/schemas/auth.ts:14-27`, type `OidcErrorCode`. The mapping from BA/IdP errors is in `apps/api/src/oidc/errors.ts:7-24`: `state_*` becomes `flow_expired`, anything unknown becomes `provider_error`. Meanings below are from oidc-link-app-api design.md:116-130. Every code needs an es/en message.

| Code | Flows | Meaning |
|---|---|---|
| `access_denied` | all | User cancelled, or the IdP refused |
| `signup_disabled` | web, app | Sign-up is closed (`DISABLE_SIGNUP`, and at least one user exists) and there is no account |
| `account_disabled` | all | The account is disabled |
| `account_not_linked` | web, app | A local account with that email exists, but implicit linking was refused. Implicit linking needs the IdP to say the email is verified **and** the local account to be verified (oidc-login-api R26/R27, R31). In practice every existing password user gets this. **The message must say: sign in with your password, then link the account in Settings, on the web.** Also returned for a disabled user matched only by email |
| `email_missing` | web, app | The provider sends no valid email (BA `email_not_found`) |
| `email_not_verified` | link | The provider does not mark the email as verified |
| `email_mismatch` | link | The provider's email differs from the account's (BA `email_does_not_match`) |
| `already_linked` | link | That identity belongs to another user (BA `account_already_linked_to_different_user`) |
| `flow_expired` | all | Expired (state cookie 5 min, flow cookie 10 min), opened in another browser, or the session changed (`state_session_mismatch`). Retry |
| `provider_unavailable` | web, app | Discovery is down at start. In `link` this is the 503 instead |
| `provider_error` | all | Anything else, including a clash with the unique index |

---

## 4. Linking from a logged-in session (web only)

1. Check `auth-config.oidc`; if it is not null, show the linking UI.
2. Get the status from `GET /api/auth/list-accounts`: any `providerId === 'oidc'` means linked.
3. The "Link" button does `POST /api/auth/oidc/link` with fetch, then `location.assign(url)`.
4. Back on `/settings`, read `?oidc=linked` or `?oidc_error=<code>`.

Rules (`auth.ts:73-86`):
- The email must match.
- The IdP must say the email is verified; the local account does not need to be.
- The password is kept, and the session survives.
- `DISABLE_SIGNUP` does not block linking.

There is **no unlink**: `/unlink-account` is disabled and out of scope. The app has no link button, but it may show the linked status through `list-accounts` with Bearer.

---

## 5. App flow ("Mi servidor", Capacitor)

**What the server does**
1. The app opens `${server}/api/auth/oidc/login?client=app&code_challenge=<S256 of verifier>` **in the system browser**, not the WebView.
2. At the end, the server deletes the browser's web session and its cookie (`plugin.ts:145-159`). So an existing web session in that browser is signed out.
3. It stores only the SHA-256 of a one-time code: a `verification` row `oidc-app:<sha256>` holding `{ userId, challenge }`, valid 2 min.
4. It redirects to `${BASE_URL}/app-login#code=<code>`, or `#error=<code>` on failure.

The server **does not know the app's scheme** and never redirects to it. A direct 302 to the scheme was rejected (design:95).

**`/app-login` is expected to be a public SPA page; it does not exist yet** (design:134). It must:
- read the fragment and remove it from history;
- require **one tap** ("Abrir la app") to open the app's custom scheme with the code;
- warn: "if you didn't start this login, close this page";
- show the message for `#error=`;
- do nothing without a fragment.

**What the app must do** (design:136, acceptance of #92):
- Generate the verifier (43–128 base64url characters) and persist it so it survives the process being killed. The test helper uses 32 random bytes in base64url, challenge `sha256(verifier).base64url` (`apps/api/test/oidc-provider.ts:315-318`).
- Receive the deep link, then call `authClient.$fetch('/oidc/exchange', { method: 'POST', body: { code, codeVerifier } })`.
- Only exchange if it has a pending verifier from a login it started itself, and delete that verifier after use, **even if the exchange fails**.

How this fits the bearer session from mobile-auth-api:
- The existing `onSuccess` in `apps/web/src/lib/auth-client.ts:16-19` already stores `set-auth-token` in server mode via `setSessionToken`. The token lives in localStorage `ikrive.sessionToken` (`apps/web/src/lib/server.ts`).
- After that, Bearer works as with a password sign-in.
- The app's origin must be in `TRUSTED_ORIGINS` (default `capacitor://localhost,https://localhost`); Android is `https://localhost` (`capacitor.config.json` has `androidScheme: https`).

Still to build on the client:
- the custom scheme and intent filter: `AndroidManifest.xml` only has MAIN/LAUNCHER;
- a way to open the system browser: `@capacitor/browser` is not installed, and `@capacitor/app` is only used for `backButton` and `resume`, so `appUrlOpen` handling is needed;
- the `/app-login` route;
- verifier storage;
- error UI.

Risks noted in the specs: someone who sees a `code_challenge` can run their own login with it and hand the app that code; a malicious app can register the same scheme. These are mitigated by the tap, the warning, and the pending-verifier rule.

---

## 6. Env vars

Defined in `apps/api/src/config.ts:17-29,69-72,81-102`. Values are trimmed, and blank counts as unset. If none is set, OIDC is off (`config.OIDC = null`).

| Variable | Default | Rule |
|---|---|---|
| `OIDC_ISSUER_URL` | — | Required with the other two. http(s), no credentials, query or fragment. Must equal the `issuer` in `/.well-known/openid-configuration` (`discovery.ts:73`) |
| `OIDC_CLIENT_ID` | — | Required with the other two |
| `OIDC_CLIENT_SECRET` | — | Required with the other two |
| `OIDC_PROVIDER_NAME` | `SSO` | Optional. Set on its own, it counts as an incomplete config and errors |

- If any of the three required ones is missing or invalid, both the server and the jobs fail to start.
- Related: `BASE_URL`, `TRUSTED_ORIGINS` and `DISABLE_SIGNUP`.
- Scopes are fixed at `openid profile email`. The IdP signs in with PKCE S256 and `client_secret_basic`, or `client_secret_post` if that is the only one announced (`provider.ts`).

Existing docs:
- `docs/self-hosting.md:62-65` (variable table) and `:121-128` ("Exposición a internet": OIDC routes, 20/min, warning about proxy access logs).
- `.env.example:18-23`.
- No IdP example guide yet; that belongs to #92. There is no OIDC mention in docs/mobile.md.

---

## 7. Items deferred to #92 (oidc-login-web)

- **Login button** only when `auth-config.oidc` is set, showing `name`; web and APK "Mi servidor". Login page shows the message for `?oidc_error`.
- **Messages** for every code in es and en. `account_not_linked` must explain how to link.
- **Settings (web only):** link button and linked status via `list-accounts`, reading `?oidc` / `?oidc_error`. Do not block re-linking (link-app design:7,12,132).
- **`/app-login` page** with the tap and the warning (design:9,134).
- **App:** scheme, verifier handling, exchange, verifier deleted even on failure (design:37,136).
- **Self-hosting guide** with an IdP example (oidc-login-api design:44,164). It must warn that an IdP that recycles emails lets the new owner link to the account that used it (`progress/review_oidc-login-api.md:108`), and that a proxy access log records the callback query.
- **Real-IdP manual test**, over HTTPS, browser and APK. `docs/PLAN.md:256` keeps the OIDC phase open until #92.
- **Out of scope everywhere:** unlink, linking from the app, IdP logout, App Links, multiple providers.
