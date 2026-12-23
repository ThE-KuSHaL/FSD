# SAMPADA

Minimalist Smart Academic & Resource Management Platform built with **HTML, CSS, JavaScript**, **Node.js + Express.js**, **MongoDB / Mongoose**, **JWT + RBAC**, **Chart.js**, and **Nodemailer**.

## Project Structure

```text
SAMPADA/
├── app.js            # Express server, REST API routes, serves public/
├── models.js         # MongoDB connection, User/Resource/Booking schemas, auto-seed
├── helpers.js        # JWT auth, RBAC, conflict detection + suggestions, Nodemailer, analytics
├── package.json      # Dependencies
└── public/
    ├── index.html    # Login/Register + role-based dashboard (Chart.js CDN)
    ├── style.css     # Styles
    ├── app.js        # Frontend API client, auth, resource/booking UI
    └── charts.js     # Chart.js utilization & booking charts + users table
```

## Prerequisites

- **Node.js** (v18+) and **npm**
- **MongoDB** running locally on `mongodb://127.0.0.1:27017` (or a **MongoDB Atlas** URI via `MONGO_URI`)

## How to Run Locally

1. Clone the repository and enter the folder:
   ```bash
   git clone https://github.com/ThE-KuSHaL/FSD.git
   cd FSD
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the server:
   ```bash
   npm start
   ```
   On first run, if the database is empty, sample users, 8 campus resources, and 4 bookings are seeded automatically.

4. Open the app in your browser:
   ```text
   http://localhost:3000
   ```

## Demo Accounts

| Role | Email | Password | Permissions |
|---|---|---|---|
| Admin | `admin@sampada.edu` | `Admin@12345` | Manage resources, approve/reject/cancel bookings, view users & Chart.js analytics |
| Faculty | `faculty@sampada.edu` | `Password@123` | Browse resources, check slots, create/cancel own bookings |
| Student | `student@sampada.edu` | `Password@123` | Read-only browse & view busy slots (`403` on booking/admin APIs) |

## Optional Environment Variables

No `.env` file is required for local development. Set these in your shell or hosting platform (e.g., Render) when needed:

- `PORT` — server port (default: `3000`)
- `MONGO_URI` — MongoDB Atlas connection string (default: `mongodb://127.0.0.1:27017/sampada_vs`)
- `JWT_SECRET` — secret key for signing JWT tokens (required in production)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` — Nodemailer email credentials (if omitted, emails are skipped safely with a console log)

## Key REST API Endpoints (for Postman)

- `GET /api/health` — server health check
- `POST /api/auth/register` — register Student or Faculty
- `POST /api/auth/login` — login and receive JWT token
- `GET /api/auth/me` — current user profile (Bearer token)
- `GET /api/resources` — list/filter resources (`?search=&type=`)
- `GET /api/resources/:id/slots?date=YYYY-MM-DD` — busy slots for a resource
- `POST /api/resources` | `PUT /api/resources/:id` | `DELETE /api/resources/:id` — Admin CRUD
- `POST /api/bookings/check` — check overlap & get free slot/room suggestions
- `POST /api/bookings` — create booking (Faculty/Admin; returns `409` with suggestions on conflict)
- `GET /api/bookings` — own bookings (Faculty) or all bookings (Admin)
- `PUT /api/bookings/:id/status` — `{ status: "approved" | "rejected" | "cancelled", remarks }`
- `GET /api/analytics` — utilization & booking statistics (Admin)
- `GET /api/users` — registered users list (Admin)

## Deployment

- **Backend (Render):** Deploy the repo root with Build Command `npm install`, Start Command `npm start`, and set `MONGO_URI`, `JWT_SECRET` (plus optional `SMTP_*`) in Render Environment Variables.
- **Frontend (Vercel):** Update the fallback backend URL in `public/app.js` line 3 to your Render API URL and deploy the `public/` directory as a static site.
