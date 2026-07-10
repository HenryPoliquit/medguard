# MedGuard — frontend

The MedGuard single-page app: Vue 3 + Vite + Vuetify + Pinia. It talks directly to
**Supabase** via `@supabase/supabase-js` (Auth, PostgREST, the `check_interactions` RPC)
and renders the "Apothecary Editorial" interface (patient lookup, medication ledger,
interaction analysis). Deployed to Vercel.

For the project overview, architecture, and full setup see [`../docs`](../docs).

## Setup

```sh
npm install
cp .env.example .env          # VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
```

Requires a Supabase project with the schema applied — see
[`../supabase/README.md`](../supabase/README.md) and [`../docs/setup.md`](../docs/setup.md).

## Scripts

| Command | Does |
|---------|------|
| `npm run dev` | Start the dev server (http://localhost:5173) |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Preview the production build |
| `npm test` | Run unit tests (Vitest) |
| `npm run lint` | Lint and auto-fix (ESLint) |
| `npm run format` | Format `src/` (Prettier) |

## Where things live

- `src/views/` — `HomeView`, `LoginView`, `Dashboard`
- `src/components/` — `NavBar`, `AppFooter`, `PatientSearch`
- `src/stores/store.js` — auth / interactions / patient Pinia stores (supabase-js)
- `src/util/` — `supabase.js` (client), `qr.js` (QR image decode), `validation.js`
- `src/assets/medguard.css` — the design system

## Recommended IDE

[VSCode](https://code.visualstudio.com/) + [Volar](https://marketplace.visualstudio.com/items?itemName=Vue.volar)
(disable Vetur). Config reference: [Vite](https://vite.dev/config/).
