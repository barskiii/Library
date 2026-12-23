# Athenaeum — University Library & CMS

A full-stack university library portal and content management system featuring a student borrowing portal (with a 2-book active loan cap), a librarian circulation desk, and an admin catalog & user management console.

## Features

- **Student Portal** — Browse and search the catalog, request rentals, manage active loans and renewals, join/leave waitlists, and submit returns.
- **Librarian Circulation Desk** — Approve or decline rental requests, confirm book returns, and send overdue/due-date reminders.
- **Admin CMS Console** — Add, edit, and remove catalog entries; perform manual rent/return actions; manage user accounts (approve, reject, suspend, reactivate, change roles); export circulation history; and reset demo state.
- **Authentication & Verification** — Account registration, login, email verification, and password reset flows backed by Supabase (with optional Resend email delivery).

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, Lucide Icons, Motion
- **Backend:** NestJS, Express (`server.ts` serves both the `/api` routes and the Vite/static frontend)
- **Database:** Supabase (PostgreSQL — schema in `supabase/schema.sql`)
- **Email (optional):** Resend API

## Getting Started

### Prerequisites

- Node.js (v18+ recommended)
- A Supabase project (optional if running against your configured environment)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

| Variable | Description |
| --- | --- |
| `PORT` | Server port (defaults to `3000`) |
| `SUPABASE_URL` | Your Supabase project URL (server-side only) |
| `SUPABASE_SECRET_KEY` | Supabase secret key (`sb_secret_...`) or legacy `service_role` key |
| `SESSION_SECRET` | Secret used to sign session tokens (random per restart if omitted) |
| `RESEND_API_KEY` | Optional Resend API key for verification and password reset emails |
| `MAIL_FROM` | Optional sender email address (e.g. `Athenaeum Library <no-reply@yourdomain.edu>`) |
| `SEED_DEMO_PASSWORD` | Optional password for seeded demo accounts (defaults to `Athenaeum2026!`) |

### 3. Set up the database

Run [`supabase/schema.sql`](supabase/schema.sql) in your Supabase SQL Editor to create the required tables and policies.

### 4. Run the development server

```bash
npm run dev
```

The server starts on `http://localhost:3000` with Vite middleware for the frontend and NestJS handling `/api/*`.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the NestJS + Vite dev server (`tsx server.ts`) |
| `npm run build` | Build the frontend bundle to `dist/` |
| `npm run start` | Start the server (`tsx server.ts`) |
| `npm run preview` | Preview the built frontend with Vite |
| `npm run lint` | Type-check the project (`tsc --noEmit`) |
| `npm run clean` | Remove build artifacts (`dist` and `server.js`) |

## Project Structure

```text
├── server.ts                  # NestJS + Express/Vite entrypoint
├── supabase/
│   └── schema.sql             # Database schema
├── src/
│   ├── components/            # Auth, Student, Librarian, and Admin views
│   ├── context/               # LibraryContext state provider
│   ├── data/                  # Seed data
│   ├── server/
│   │   ├── app.module.ts      # NestJS root module
│   │   ├── auth/              # Auth & admin user management
│   │   ├── books/             # Catalog CRUD
│   │   ├── circulation/       # Loans, requests, waitlist, history
│   │   └── supabase/          # Supabase client service
│   └── types/                 # Shared TypeScript types
└── vite.config.ts
```

## API Overview

- **Auth & Users (`/api/auth/*`, `/api/admin/users/*`)** — Login, register, email verification, password reset, current session (`GET /api/auth/me`), and admin user management.
- **Catalog (`/api/books`)** — List, create, update, and delete books.
- **Circulation (`/api/*`)** — State, history, CSV export, rental requests, renewals, returns, waitlists, reminders, and admin manual actions.
