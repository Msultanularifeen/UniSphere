# UniSphere

University community app combining batch-prioritized feeds, autoplay videos with custom player controls, WhatsApp-style real-time chat & contacts, Google Maps location tagging, full-screen photo viewing, numbered multi-file uploads, and an owner-only admin dashboard.

**Developer:** Muhammad Sultan Ul Arifeen (BS Physics, Batch 2024)

## 100% Free Stack (No Credit Card Required)

- **Hosting:** GitHub + Vercel (free)
- **Accounts & Database:** Firebase **Authentication** + **Cloud Firestore** (free **Spark** plan — no billing or Storage bucket needed)
- **Photos, Videos & Voice Notes:** **Cloudinary** free unsigned uploads (free tier, no credit card)

## Deploy on GitHub + Vercel

1. Push this repository to **GitHub**.
2. Create a free account at [cloudinary.com](https://cloudinary.com) (no credit card needed):
   - Copy your **Cloud name** from the Dashboard.
   - Go to **Settings → Upload → Upload presets → Add upload preset**.
   - Set **Signing mode** to **Unsigned**, click **Save**, and copy the preset name.
3. Go to **Vercel** → *Add New Project* → select this GitHub repo.
4. Under **Environment Variables**, add:
   - `VITE_CLOUDINARY_CLOUD_NAME` = your Cloudinary cloud name
   - `VITE_CLOUDINARY_UPLOAD_PRESET` = your unsigned preset name
   - *(Optional)* `VITE_GOOGLE_MAPS_API_KEY` for interactive maps and location autocomplete
5. Click **Deploy** (Vercel automatically uses `npm run build` and `dist/`).

## One-time Firebase Console checklist (Free Spark Plan)

1. **Authentication → Sign-in method:** Enable **Email/Password**.
2. **Authentication → Settings → Authorized domains:** Add your deployed `*.vercel.app` domain.
3. You do **NOT** need to enable Firebase Storage or upgrade to the Blaze plan.

## First-time Admin setup

Once deployed, open your Vercel URL. Since no admin account exists yet, the first screen automatically lets you claim the sole **Admin** account with your mobile number and password. Once created, the admin bootstrap lock prevents anyone else from ever becoming admin.
