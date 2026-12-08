# SHU-Pool

SHU-Pool is a full-stack carpooling platform for Salim Habib University students. Drivers offer rides (including recurring weekly rides); passengers search with filters, book seats, get notified, and rate each other after completed trips. Dashboards show money and CO₂ saved.

## Tech Stack

- **Frontend:** React 18, Vite 5, React Router 6, TanStack React Query, Axios, Tailwind CSS 3, Framer Motion, React Leaflet, React Toastify, Lucide icons
- **Backend:** Node.js, Express 4, Mongoose 8, JWT, bcryptjs, express-validator, Nodemailer, CORS, dotenv
- **Database:** MongoDB (Atlas or local; zero-setup demo via `mongodb-memory-server`)

## Features

- Passenger/driver registration and JWT login (passwords hashed with bcrypt)
- Real forgot/reset password flow (hashed, expiring token; SMTP email or demo link)
- Offer rides with map location picker, fare suggestion, and **recurring weekly rides** (pick weekdays + weeks)
- Ride search with **filters** (route, date, price, seats), **sorting**, and **pagination**; past rides auto-expire
- Atomic seat booking (no overselling), duplicate-booking and own-ride guards, safe cancellation with seat restore
- Ride lifecycle: OPEN → IN_PROGRESS → COMPLETED / CANCELLED / EXPIRED
- **Ratings & reviews** after completed rides (passenger ↔ driver), shown on profiles and ride cards
- **In-app notifications** (booking created/cancelled, ride started/completed/cancelled, review received) with unread badge
- **Dashboard stats:** rides taken/offered, passengers carried, money saved vs solo travel, CO₂ saved, earnings, rating
- Profiles with vehicle details, student ID, department, and received reviews
- Security: env-only JWT secret (≥32 chars), session invalidation on password reset, no self-assigned ADMIN role, CORS allow-list, auth rate limiting, public-profile privacy

## Quick Start (demo, no MongoDB install)

Backend (terminal 1):

```bash
cd backend
npm install
cp .env.example .env   # keep MONGODB_MEMORY=true, set a long JWT_SECRET
npm run dev
```

Frontend (terminal 2):

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 — register a driver and a passenger to try the full flow. In demo mode the forgot-password page shows a clickable demo reset link.

## Real MongoDB

Set `MONGODB_URI` in `backend/.env` (and remove/ignore `MONGODB_MEMORY`). For Atlas, allow your server IPs in Network Access (Vercel/serverless needs `0.0.0.0/0`).

## Environment Variables (backend/.env)

| Variable | Purpose |
| --- | --- |
| `PORT` | API port (default 8080) |
| `MONGODB_URI` | MongoDB connection string |
| `MONGODB_MEMORY` | `true` = ephemeral in-memory Mongo for demo |
| `MONGODB_DATABASE` | Database name (default `shupool`) |
| `JWT_SECRET` | **Required**, random ≥32 characters |
| `JWT_EXPIRATION` | Token lifetime in ms (default 86400000) |
| `FRONTEND_ORIGIN` | Comma-separated CORS origins |
| `FRONTEND_URL` | Base URL used in password-reset links |
| `SMTP_HOST/PORT/USER/PASS/FROM` | Optional email sending for reset links |
| `EXPOSE_RESET_LINK` | `true` (non-prod only) returns reset link in API response |
| `SOLO_RATE_PER_KM` | Solo-travel baseline for savings stats (default 55) |
| `CO2_KG_PER_KM` | CO₂ estimate factor (default 0.12) |

Never commit real secrets. Rotate any secret that was ever committed.

## API Overview

- `POST /api/auth/signup|signin|forgot-password|reset-password`
- `GET/PUT /api/users/profile`, `GET /api/users/:id` (public profile)
- `GET /api/rides/search` (filters/sort/pagination), `POST /api/rides/offer` (supports recurring), `GET /api/rides/my-rides`, `PUT /api/rides/:id/status`
- `POST /api/bookings/book/:rideId?seats=n`, `POST /api/bookings/cancel/:id`, `GET /api/bookings/my-bookings`
- `POST /api/reviews`, `GET /api/reviews/user/:id`, `GET /api/reviews/booking/:id`
- `GET /api/notifications`, `PATCH /api/notifications/read-all`, `PATCH /api/notifications/:id/read`
- `GET /api/stats/me`

## Tests

```bash
cd backend && npm test   # integration tests (auth reset, filters, booking atomicity, reviews, notifications, stats)
cd frontend && npm run build
```

## Deploy Notes

- Backend: any Node host (Render/Railway/VPS) with the env vars above; set `FRONTEND_ORIGIN` to your frontend domain.
- Frontend: Vercel/Netlify static build (`npm run build`, output `dist`); point `/api` to the backend (Vite proxy is dev-only — use a rewrite or `VITE_API_URL`-style base in production hosting config).
- Database impact of the completion work: additive only (new `reviews`/`notifications` collections, optional fields). Existing data is preserved; no migration needed.

## Project Structure

```text
backend/src/{config,middleware,models,routes,utils}
frontend/src/{components,pages,services,hooks,utils}
```
