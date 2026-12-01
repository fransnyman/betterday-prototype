# BetterDay – functional prototype (HUM-297 usability study)

A mobile web app built from the team's Figma design. It covers exactly what the study needs:

- **Task 1 – add an activity:** Home → Add Activity → choose habit → duration & repeat → time & reminder → Review → Save to My Day. The new card appears with a "New" tag and the toast "Added · … at …" (Undo, hides after 4 s).
- **Task 2 – change a time:** Home → Edit (top left) → tap a card → Edit activity → pick a time → Save. The card's time label updates and the toast "Saved · … at …" appears (Undo).
- Tapping a card *outside* edit mode opens the activity screen (Start → live countdown with Pause / End early → "Nicely done!"). This is the "wrong path" the study observes.
- Cancel asks "Discard this activity?"; Save stays grey until something changes; times already used are shown as "Taken".
- Data is kept in `localStorage`. **Reset demo data** (small link at the bottom of Home) restores the four sample activities between participants.
- No fake iOS status bar or phone frame; full screen on phones, 440 px column on desktop; Apple web-app meta tags for "Add to Home Screen".

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/
```

## Put it online (public link for participants)

- **GitHub Pages:** push this folder to the team repo `betterday-prototype`, then in the repo go to Settings → Pages → Source: *GitHub Actions*. The included workflow builds and publishes on every push to `main`.
- **Without GitHub Pages:** run `npm run build` and upload the `dist/` folder to any static host (e.g. drag it into Netlify Drop).
- **Bolt.new:** open the GitHub repo in Bolt to keep iterating there with prompts.

## Files

- `src/App.jsx` – all screens and interactions
- `src/data.js` – habits, sample activities, time helpers
- `src/icons.jsx` – icons, logo, clock
- `src/styles.css` – design tokens and layout (colours and sizes from the Figma file)
