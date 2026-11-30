# Nirnay AI

**Intelligence that reasons, decisions that act.**

Built for the **Build2036 Hackathon** (Applied AI & Agentic Intelligence), **Nirnay AI** is an autonomous multi-agent decision intelligence and execution platform designed for MSMEs, startups, enterprise teams, and public organizations.

Unlike conventional chatbots, Nirnay AI runs a structured multi-agent orchestration pipeline with evidence grounding, deterministic weighted scoring, explicit human-in-the-loop approval gates, and actionable execution tracking.

---

## Multi-Agent Orchestration Pipeline

```text
User Problem + Knowledge Base Docs
        │
        ▼
1. AI Orchestrator       (Decomposes problem, extracts constraints, assigns directives)
        │
        ▼
2. Research Agent        (Extracts facts with doc/row/page citations, flags gaps)
        │
        ├────────────────────────────┐
        ▼                            ▼
3. Reasoning Agent          4. Risk Agent        (Parallel Execution)
(Generates & scores         (Evaluates financial,
 strategic alternatives)     operational, technical,
                             & implementation risks)
        │                            │
        └────────────┬───────────────┘
                     ▼
        Deterministic Scoring Matrix
                     │
                     ▼
5. Planning Agent        (Builds phased roadmap, tasks, dependencies, KPIs)
                     │
                     ▼
6. Verification Agent    (Audits contradictions & unsupported claims; max 1 revision loop)
                     │
                     ▼
Human Approval Center    (Approve / Reject / Request Revision with audit trail)
                     │
                     ▼ (on explicit approval)
Action Center            (Kanban board, CSV export, .ics calendar milestones, audit log)
```

---

## Key Features

- **Executive Dashboard**: Real-time metrics computed from workspace records, 7-day decision/task activity chart (Recharts), recent agent executions, and decision history.
- **Decision Studio**: Structured problem intake (objectives, budget, timeline, resources, attached documents) with 1-click illustrative scenarios including the flagship **₹10 Lakh Indian Manufacturing MSME** cost optimization case.
- **Agent Workspace**: Live Server-Sent Events (SSE) execution monitoring, stage graph, measured execution durations, structured JSON payload inspection, and failure retry controls.
- **Knowledge Base**: PDF (`unpdf`), CSV, and TXT upload and text extraction with search, previews, deletion, and strict untrusted-data isolation tags during prompting.
- **Decision Reports**: Structured executive reports with visible criteria weights, deterministic weighted totals (no arbitrary AI confidence percentages), risk matrices, verification findings, print layout, and Markdown/JSON export.
- **Approval Center**: Mandatory human sign-off before implementation tasks are generated.
- **Action Center**: To Do / In Progress / Completed task board, progress & priority editing, CSV export, `.ics` calendar export, and complete audit history.
- **Settings**: Dark/Light theme, organization profile, auto-revision toggle, customizable deterministic criteria weights, server model/API connection status, and full JSON workspace export.

---

## Tech Stack

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, Lucide Icons, Recharts
- **Backend**: Node.js, Express, `@google/genai` (server-side only), Multer, `unpdf`
- **Database & Deployment**: Unified `DataRepository` abstraction with dual implementation:
  - `SupabaseRepository`: Production-grade PostgreSQL storage, Row Level Security (RLS) enforcement, user-scoped workspaces, and atomic RPC approval transactions.
  - `LocalFileRepository`: Fast zero-config atomic JSON persistence for local offline development and automated testing.
  - Supabase Auth: Complete authentication suite (Sign in, Registration, Logout, Password Reset) with session persistence and authenticated identity binding.
- **Serverless / VPS Deployment**: Vercel configuration (`vercel.json`, `api/index.ts`) and Node.js production server (`dist/server.js`).

---

## Supabase PostgreSQL & Auth Setup

1. In your [Supabase Dashboard](https://supabase.com), open the **SQL Editor**.
2. Run the complete `supabase/schema.sql` before starting this release, including on an existing installation. Reapplying it refreshes the named policies, table grants and RPCs. It creates:
   - 8 core tables: `profiles`, `documents`, `decisions`, `agent_runs`, `decision_reports`, `approvals`, `tasks`, and `audit_logs`.
   - Comprehensive Row Level Security (RLS) policies isolating user data via `auth.uid() = user_id`.
   - `record_approval_and_generate_tasks` atomic stored procedure for tamper-proof human sign-offs.
3. Configure your project credentials in `.env`:
   ```bash
   SUPABASE_URL=https://your-project.supabase.co
   SUPABASE_ANON_KEY=your-public-key
   SUPABASE_SECRET_KEY=your-server-only-key
   ```
4. Start the application:
   ```bash
   npm run dev
   ```
   The backend automatically connects to Supabase, enforces user token validation via Bearer headers, and isolates workspaces by user account.

---

## Environment Variables

Copy `.env.example` to `.env` for local development (never commit `.env` or real secrets):

| Variable | Description | Default |
| --- | --- | --- |
| `GEMINI_API_KEY` | Server-side Google Gemini API key | *(required for live AI)* |
| `GEMINI_MODEL` | Free-tier Gemini model alias | `gemini-3.5-flash-lite` |
| `SUPABASE_URL` | Supabase Project API URL | *(required for database)* |
| `SUPABASE_ANON_KEY` | Supabase Client Publishable Key | *(required for auth & client access)* |
| `SUPABASE_SECRET_KEY` | Supabase Service Role Secret Key | *(required for trusted system writes)* |
| `VITE_SUPABASE_URL` | Frontend Supabase URL (synced with SUPABASE_URL) | *(optional in local dev)* |
| `VITE_SUPABASE_ANON_KEY` | Frontend Supabase Anon Key (synced with SUPABASE_ANON_KEY) | *(optional in local dev)* |
| `PORT` | Local and production web server port | `3000` (local) / `10000` (Render) |
| `RATE_LIMIT_MAX_REQUESTS` | Sliding-window request rate limit per minute | `30` |

---

## Local Development & Production Build

```bash
npm ci --include=dev --legacy-peer-deps
npm run dev      # Starts full-stack Express + Vite dev server on port 3000
npm run lint     # TypeScript type-check
npm run build    # Builds frontend (dist/client/) and server bundle (dist/server.js)
NODE_ENV=production npm start  # On PowerShell set $env:NODE_ENV first
```

## Security Practices

- Gemini API calls execute exclusively on the server; API keys are never exposed to the browser.
- Uploaded documents are validated by extension, MIME type, and size (5 MB max), and wrapped in `<untrusted_document>` boundaries with prompt-injection resistance instructions.
- Sliding-window rate limiting protects both general API routes and AI orchestration endpoints.
- No external or irreversible real-world action runs automatically; Action Center tasks track internal execution only after explicit human approval.

## Render release

Use the free single-instance web service in `render.yaml` with Node 22.12 or newer in the 22.x line. The public health check is `/api/health`. The build derives both browser settings from `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Any explicit Vite overrides must match. Keep the Gemini and Supabase secret keys on the server and use the existing free-tier credentials.

Configure the published origin in Supabase Auth Site URL and allowed redirect URLs for email confirmation and recovery. Agent execution and event subscriptions run in one process. After a host restart, reopen Agent Workspace and resume the interrupted decision from its persisted steps.
