# Belfast Disc Golf

Public site at `/`, editor at `/admin`.

## Run locally

    npm install
    npm run dev        # http://localhost:3000, needs ADMIN_PASSWORD (12+ characters) in .env
    npm test

Local edits and photos are saved in `data/`.

## Go live on Vercel

1. Create a project from this folder and connect a **private** Blob store. That sets the storage credentials.
2. Add the `ADMIN_PASSWORD` environment variable (12 or more characters).
3. Set `WEATHER_CONTACT` to the site's address. MET Norway, the forecast source, asks sites to identify themselves.
4. Deploy, then point the domain at the project.

## Where things are

- `lib/default-content.js`: starting text. The saved copy from `/admin` wins.
- `public/fields.js`: admin form fields, also what the server accepts.
- `public/page.js`: page template. `public/style.css`: styles.
- `src/game.js`: 3D course, bundled to `public/game.js` by `npm run build`.
- `public/shapes.js`: fairway shapes traced from the tee signs.

The "Design by" credit is switched on at the top of `public/page.js` (`SHOW_DESIGN_CREDIT`).
