# UniSphere

University community app combining batch-prioritized feeds, autoplay videos with custom player controls, WhatsApp-style real-time chat & contacts, Google Maps location tagging, full-screen photo viewing, numbered multi-file uploads, and an owner-only admin dashboard.

**Developer:** Muhammad Sultan Ul Arifeen (BS Physics, Batch 2024)

## Deploy on GitHub + Vercel (No separate backend server needed)

UniSphere connects directly from the browser to **Firebase Authentication**, **Cloud Firestore**, and **Firebase Storage** — so uploading to GitHub and deploying on Vercel alone works with zero 404 errors.

1. Push this repository to **GitHub**.
2. Go to **Vercel** → *Add New Project* → select this GitHub repo → click **Deploy** (Vercel automatically uses `npm run build` and `dist/`).
3. Optional: in **Vercel** → *Project Settings → Environment Variables*, add `VITE_GOOGLE_MAPS_API_KEY` if you want the interactive map and location autocomplete (without it, location typing still works cleanly).

## One-time Firebase Console checklist

Before your first sign-up on Vercel:
1. **Authentication → Sign-in method:** Enable **Email/Password** (used internally so students can sign in with their mobile number + password).
2. **Authentication → Settings → Authorized domains:** Add your deployed `*.vercel.app` domain.
3. **Storage:** Click **Get Started** to enable Firebase Storage for unlimited-size photos, videos, avatars, and voice notes.

## First-time Admin setup

Once deployed, open your Vercel URL. Since no admin account exists yet, the first screen automatically lets you claim the sole **Admin** account with your mobile number and password. Once created, the admin bootstrap lock prevents anyone else from ever becoming admin.
