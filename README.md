# Redaction Productivity Dashboard

A production-ready full-stack web application for tracking and analysing redaction team productivity. Upload Microsoft Forms Excel exports daily, prevent duplicate imports, and view AHT-weighted productivity metrics through an interactive dashboard.

## Tech Stack

- **Framework**: Next.js 14 (App Router) + TypeScript
- **Styling**: Tailwind CSS
- **ORM**: Prisma
- **Database**: PostgreSQL 16
- **Charts**: Recharts
- **Excel parsing**: xlsx
- **Containerisation**: Docker + docker-compose

---

## Quick Start (Local Development)

### Prerequisites

- Node.js 20+
- Docker + Docker Compose

### 1. Clone & install dependencies

```bash
git clone <repo-url>
cd redaction-dashboard
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
# Edit .env if you need custom credentials
```

### 3. Start PostgreSQL

```bash
docker-compose up postgres -d
```

This starts a PostgreSQL 16 container on port `5432` with the credentials in your `.env`.

### 4. Run database migrations

```bash
npm run db:migrate
```

### 5. Start the dev server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Running with Docker Compose (full stack)

Builds and runs both the Next.js app and PostgreSQL together:

```bash
docker-compose up --build
```

The app will be available at [http://localhost:3000](http://localhost:3000).

To run migrations inside the container:

```bash
docker-compose exec app npx prisma migrate deploy
```

---

## Environment Variables

| Variable            | Description                                        | Default                                                  |
|---------------------|----------------------------------------------------|----------------------------------------------------------|
| `DATABASE_URL`      | PostgreSQL connection string                       | `postgresql://redaction:redaction_secret@localhost:5432/redaction_dashboard` |
| `DEFAULT_AHT`       | Fallback AHT in minutes when no target matches     | `30`                                                     |
| `POSTGRES_USER`     | Postgres username (docker-compose)                 | `redaction`                                              |
| `POSTGRES_PASSWORD` | Postgres password (docker-compose)                 | `redaction_secret`                                       |
| `POSTGRES_DB`       | Postgres database name (docker-compose)            | `redaction_dashboard`                                    |

---

## Pages

| Route               | Description                                      |
|---------------------|--------------------------------------------------|
| `/`                 | Home dashboard – summary stats + trend charts    |
| `/people`           | People list ranked by AHT-weighted output        |
| `/people/[id]`      | Individual colleague detail page                 |
| `/admin/uploads`    | Upload Excel files + view upload history         |
| `/admin/aht`        | Manage AHT targets per category/workstream       |

---

## API Endpoints

| Method | Path                        | Description                              |
|--------|-----------------------------|------------------------------------------|
| POST   | `/api/uploads`              | Upload an Excel file                     |
| GET    | `/api/uploads`              | List recent uploads                      |
| GET    | `/api/metrics/summary`      | Summary metrics (`?from=&to=`)           |
| GET    | `/api/metrics/trend`        | Daily trend data (`?days=30`)            |
| GET    | `/api/people`               | List all people (`?from=&to=`)           |
| GET    | `/api/people/[id]`          | Person detail (`?from=&to=`)             |
| GET    | `/api/admin/aht`            | List AHT targets                         |
| POST   | `/api/admin/aht`            | Create AHT target                        |
| PUT    | `/api/admin/aht/[id]`       | Update AHT target                        |
| DELETE | `/api/admin/aht/[id]`       | Delete AHT target                        |

---

## Database Schema

### `uploads`
Tracks each Excel file upload with file-level SHA-256 deduplication.

### `case_events`
One row per completed case. Row-level deduplication via a SHA-1 dedupe key derived from:
- `submitter_email` + `completed_at` + `case_ref` + `colleague`

### `aht_targets`
Manual AHT (Average Handling Time) targets in minutes per `category` + optional `workstream`.

---

## Deduplication

**File-level**: SHA-256 hash of the entire file buffer is stored in `uploads.hash` (UNIQUE). Re-uploading the same file returns HTTP 409.

**Row-level**: A SHA-1 hash of `(lower(email)|completed_at_iso|case_ref|lower(colleague))` is stored in `case_events.dedupe_key` (UNIQUE). Duplicate rows are counted and skipped, not rejected.

---

## AHT Lookup Order

1. Match `aht_targets` where `category` + `workstream` + `is_active = true`
2. Else match `aht_targets` where `category` only + `is_active = true`
3. Else fall back to `DEFAULT_AHT` environment variable (default: 30 minutes)

---

## Excel Column Mapping

The parser performs flexible header matching (case-insensitive, ignores non-alphanumeric). Supported column names:

| Field              | Accepted header names                                    |
|--------------------|----------------------------------------------------------|
| `case_ref`         | Case Ref, Case Reference                                 |
| `workstream`       | Workstream                                               |
| `task`             | Task                                                     |
| `category`         | Category                                                 |
| `status`           | Status                                                   |
| `team_manager`     | Team Manager                                             |
| `colleague`        | Colleague                                                |
| `submitter_name`   | Submitter Name, Name                                     |
| `submitter_email`  | Submitter Email, Email                                   |
| `completed_at`     | Completed At, Completion Date, Date Completed, Start Time |

---

## NPM Scripts

```bash
npm run dev          # Start development server
npm run build        # Generate Prisma client + build Next.js
npm run start        # Start production server
npm run db:migrate   # Apply pending Prisma migrations
npm run db:reset     # Reset database (drops all data)
npm run db:studio    # Open Prisma Studio (database GUI)
npm run lint         # Run ESLint
```
