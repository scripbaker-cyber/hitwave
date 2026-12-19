# HitWave

Today's viral songs worldwide and in Tamil, Telugu, Malayalam, Kannada and Hindi.
Tap a song and it plays right inside the app, then moves on to the next song.
The charts update by themselves every morning.

## One-time setup (about 10 minutes, free)

### 1. Get a free YouTube API key
1. Go to https://console.cloud.google.com and sign in with your Google account.
2. Create a project (any name, e.g. "HitWave").
3. Open **APIs & Services → Library**, search **YouTube Data API v3**, press **Enable**.
4. Open **APIs & Services → Credentials → Create credentials → API key**. Copy the key.

### 2. Put the app on GitHub
1. Sign in at https://github.com (create a free account if needed).
2. Press **New repository**, name it `hitwave`, make it **Public**, and create it.
3. Press **uploading an existing file**, and drag in **everything inside this folder**
   (including the hidden `.github` folder: on Mac press Cmd+Shift+. in Finder to see it).
   Press **Commit changes**.

### 3. Add your key
In the repository: **Settings → Secrets and variables → Actions → New repository secret**.
Name: `YT_API_KEY`  Value: the key from step 1.

### 4. Turn on the website
**Settings → Pages**: Source **Deploy from a branch**, Branch **main**, folder **/ (root)**, Save.
Your app's address appears there, like `https://YOURNAME.github.io/hitwave/`.

### 5. Load the first charts
**Actions** tab → **Update charts daily** → **Run workflow**. After about a minute the charts are filled.
From now on it runs by itself every day at about 5:47 AM India time.

## Install it
- **iPhone / iPad:** open your app address in Safari → Share → **Add to Home Screen**.
- **Android:** open it in Chrome → ⋮ → **Install app**.
- **Mac / Windows:** open it in Chrome or Edge → install icon in the address bar (or ⋮ → Install HitWave).
  On a Mac with Safari: File → **Add to Dock**.

## Good to know
- Songs play through YouTube's official player, which picks the best quality your connection allows.
- On iPhone, YouTube stops playing when the screen locks or you leave the app. On computers it keeps playing in the background.
- A song whose owner blocks playback outside YouTube is skipped automatically.
- The daily update uses about 600 of the 10,000 free YouTube API units per day.
