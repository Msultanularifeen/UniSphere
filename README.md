# UniSphere

University community app combining batch-prioritized feeds, autoplay videos with custom player controls, WhatsApp-style real-time chat & contacts, and an owner-only admin dashboard.

**Developer:** Muhammad Sultan Ul Arifeen (BS Physics, Batch 2024)

## Run locally

```bash
npm install
npm run dev
```

The server starts on `http://localhost:3000`.

## Environment variables

Copy `.env.example` to `.env` and configure any optional values:

- `SESSION_SECRET` — secret used to sign session tokens
- `ADMIN_PHONE` / `ADMIN_PASSWORD` — optional preset admin credentials (if empty, first run opens a one-time Admin Setup screen)

## Deploy via GitHub & Vercel

1. Push this repository to GitHub (`.data/`, `uploads/`, and `.env` are already ignored by `.gitignore`).
2. Import the repository into Vercel — `vercel.json` is preconfigured to run `npm run build` and serve `dist/`.
3. **Full-stack note:** This app includes an Express backend (`server.ts`) for authentication, chunked unlimited media uploads (`/api/media/upload/*`), live Server-Sent Events (`/api/events`), and local disk storage. Vercel's static/serverless hosting only serves the frontend cleanly; to keep logins, chats, and video uploads working outside AI Studio, run `server.ts` on a persistent Node host (e.g., Cloud Run, Railway, or Render) and point `/api/*` requests to it.
