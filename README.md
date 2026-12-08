# SHU-Pool

SHU-Pool is a full-stack carpooling platform for drivers and passengers. It provides JWT-based authentication, role-based access, ride creation and discovery, bookings, ride management, profiles, and a responsive React interface.

## Tech Stack

### Frontend

- React 18
- Vite 5
- React Router 6
- TanStack React Query
- Axios
- Tailwind CSS 3
- Framer Motion
- React Leaflet and Leaflet
- React Toastify
- Lucide React

### Backend

- Node.js
- Express.js
- Mongoose
- jsonwebtoken
- bcryptjs
- express-validator
- dotenv
- CORS
- Nodemon

### Database

- MongoDB

## Features

- Passenger and driver registration
- Email and password login
- JWT authentication and protected routes
- Driver profile and vehicle information
- Ride creation and availability management
- Ride search and booking
- Passenger and driver ride dashboards
- Ride and booking management
- User profile management
- Password reset request flow

## Prerequisites

- Node.js 18 or later
- npm
- A reachable MongoDB database

## Getting Started

Run the backend and frontend in separate terminals.

### 1. Configure MongoDB

Set `MONGODB_URI` in the backend terminal to a valid MongoDB connection string:

```powershell
$env:MONGODB_URI = "mongodb+srv://<username>:<password>@<cluster-host>/shupool?retryWrites=true&w=majority"
```

For a local MongoDB instance, use a standard URI such as:

```powershell
$env:MONGODB_URI = "mongodb://localhost:27017/shupool"
```

For local development without installing MongoDB, copy `.env.example` to `.env` and keep `MONGODB_MEMORY=true`. The backend will run an ephemeral MongoDB instance and clear its data when the process stops.

URL-encode special characters in MongoDB usernames or passwords. Do not commit credentials or production connection strings to the repository.

### 2. Start the Backend

From the repository root:

```powershell
cd backend
npm install
npm run dev
```

The Express API starts on `http://localhost:8080`.

### 3. Start the Frontend

Open a second terminal from the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Vite starts the application on `http://localhost:5173` by default. Vite proxies `/api` requests to `http://localhost:8080`, so both processes must be running.

## Frontend Commands

Run these commands from `frontend/`:

```powershell
npm run dev      # Start the development server
npm run build    # Create a production build
npm run preview  # Preview the production build
npm run lint     # Run ESLint
```

## Backend Commands

Run these commands from `backend/`:

```powershell
npm run dev          # Run with Nodemon
npm start            # Run without file watching
npm test             # Run Node tests
```

## Configuration

The backend reads environment variables from `backend/.env`. A template is available in `backend/.env.example`.

| Setting | Environment variable | Default |
| --- | --- | --- |
| MongoDB URI | `MONGODB_URI` | Required |
| MongoDB database | `MONGODB_DATABASE` | `shupool` |
| Backend port | `PORT` | `8080` |
| JWT secret | `JWT_SECRET` | Legacy project key for existing tokens |
| JWT expiration | `JWT_EXPIRATION` | `86400000` ms |

For production or shared environments, provide secrets through environment variables or a secure secret manager rather than storing credentials directly in source control. The JWT configuration currently uses a project configuration key and should be replaced by a unique secret outside the repository for deployment.

## API Routes

The backend exposes REST endpoints below `/api`, including:

- `/api/auth` - signup, signin, and password reset requests
- `/api/users` - user profile operations
- `/api/rides` - ride creation and ride discovery
- `/api/bookings` - ride booking operations

Frontend API calls use Axios through the Vite proxy during local development.

## Project Structure

```text
k-pool/
|-- backend/
|   |-- src/
|   |   |-- config/
|   |   |-- middleware/
|   |   |-- models/
|   |   |-- routes/
|   |   `-- utils/
|   |-- .env.example
|   `-- package.json
`-- frontend/
    `-- src/
        |-- components/
        |-- pages/
        `-- services/
```

## Usage

1. Start MongoDB and configure `MONGODB_URI`.
2. Start the Express backend.
3. Start the Vite frontend.
4. Open `http://localhost:5173`.
5. Register a passenger or driver account.
6. Sign in to access protected ride, profile, and dashboard features.
