# MedGuard — website

The MedGuard single-page app: Vue 3 + Vite + Vuetify + Pinia, deployed to Firebase Hosting. It
reads everything from the MedGuard REST API (`../medguard-api`) and signs people in with
Firebase Auth, sending the ID token with each request. It holds no data of its own.

For the project overview see the [root README](../README.md); the design rules, routes and
phone and tablet layouts are in [`CLAUDE.md`](./CLAUDE.md).

## Setup

```sh
npm install
cp .env.example .env          # VITE_API_BASE_URL + VITE_FIREBASE_*
npm run dev                   # http://localhost:5173
```

`VITE_API_BASE_URL` is the API (`http://localhost:3000` locally). The `VITE_FIREBASE_*` values
name a Firebase project with email/password sign-in enabled; the API must verify tokens against
the same project (`FIREBASE_PROJECT_ID`). There is no Auth emulator: local development signs in
against the real project. To run your own copy, create your own Firebase project and put its
web config here.

The public pages (Home, Medicines, Compare, Formulary, a brand's page) need no sign-in.

## Scripts

| Command | Does |
|---------|------|
| `npm run dev` | Start the dev server (http://localhost:5173) |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Preview the production build |
| `npm test` | Run the unit tests (Vitest; Firebase and the API are mocked) |
| `npm run lint` | Lint (ESLint) |
| `npm run format` | Format `src/` (Prettier) |

## Where things live

- `src/views/` — one component per route (`router/index.js` lists them)
- `src/components/` — shared components, among them `InteractionReadout` (how a check's results read)
- `src/stores/store.js` — the auth, interactions and medications Pinia stores
- `src/util/api.js` — the REST client; `src/util/firebase.js` — the Firebase client
- `src/config/` — the site's name and contact, severity display, disclaimers
- `src/assets/` — the design tokens and styles

## Licence

The code is Apache-2.0 ([`../LICENSE`](../LICENSE)). The data it displays is not: see
[`../NOTICE`](../NOTICE).
