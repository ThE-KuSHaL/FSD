# SAMPADA Simple

Minimalist version of **SAMPADA** — easy to read, demo, and explain in a viva.

## Structure (5 JS files, each < 150 lines)
```text
SAMPADA-Simple/
├── backend/
│   ├── models.js          # MongoDB connection + User, Resource, Booking schemas + seedData()
│   ├── helpers.js         # JWT auth, RBAC allow(), scheduling algorithm, Nodemailer, analytics
│   ├── server.js          # Express REST API routes + --seed flag
│   ├── package.json
│   └── .env.example
├── frontend/
│   ├── index.html         # Login & Register
│   ├── dashboard.html     # Single role-aware dashboard (Student / Faculty / Admin)
│   ├── styles.css         # Minimalist CSS
│   ├── app.js             # API client, auth, resources, booking + conflict UI
│   ├── charts.js          # Chart.js utilization & booking statistics
│   └── vercel.json
├── render.yaml
├── SAMPADA_Postman_Collection.json
└── README.md
```

## Run Locally
```powershell
cd backend
npm install
Copy-Item .env.example .env   # Set MONGO_URI (Atlas or local) and JWT_SECRET
npm run seed                  # Creates demo users, 8 resources, 4 bookings
npm start                     # http://localhost:5000
```
Serve `frontend/` with VS Code Live Server or:
```powershell
cd frontend
python -m http.server 5500
```
Open `http://127.0.0.1:5500/index.html`.

## Demo Credentials
- **Admin:** `admin@sampada.edu` / `Admin@12345`
- **Faculty:** `faculty@sampada.edu` / `Password@123`
- **Student:** `student@sampada.edu` / `Password@123`

## Deploy
- **Backend (Render):** Use `render.yaml` (`rootDir: backend`, `startCommand: npm start`).
- **Frontend (Vercel):** Set `PRODUCTION_API_URL` in `frontend/app.js` and deploy `frontend/`.
