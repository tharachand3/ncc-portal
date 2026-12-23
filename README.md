# NCC Portal, SASTRA SRC

A website for running an NCC unit: attendance, points, ranks, schedule, camps, documents and announcements.
It is a personal, open source project and is not yet an official service of the university.

## Try the demo
**Online:** https://ncc-portal-demo.vercel.app. Press "Open as the ANO" or "Open as a cadet".
What you change there is only kept for a short time.

**On your computer:** needs [Node.js](https://nodejs.org) 24 or newer.

```
npm install
npm run demo:reset
npm run demo
```
Open http://localhost:3210. Every demo cadet is made up. The password for all demo logins is `demo-parade-2026`.

- ANO: `ano`
- Cadets: `DEMO<batch>SD001`, `DEMO<batch>SW002` and so on. Find the numbers on the ANO's Cadets page.
  Number 001 of the oldest batch is pinned for a last camp.

**Your own copy online:** `vercel.json` and `api/index.js` run the same demo on Vercel. Import the repository there; no settings are needed.
The made-up cadets are created whenever Vercel starts a fresh copy, so changes by visitors disappear after a while.
Never use this for real cadets: they need a server that keeps its files.

## Use it for real
```
npm run create-ano -- <username>
npm start      # opens on port 3000
```
The first command prints a temporary password. Run it again if the ANO forgets theirs.
Then log in and:

1. **Cadets, Add or edit names**: type or paste names. New cadets do not need a regimental number yet;
   they log in with a temporary ID like `NCC2026-014`, which keeps working after the number is added.
2. **Schedule, Plan parades**: type dates like `8 aug, 12 aug 2-6, 15 to 20 aug`, or tap days.
3. **Helpers**: let a senior cadet do some entry work until a date you choose.

When a batch finishes its three years, open **Previous cadets, Complete a batch**. Nothing is deleted: they stop being
current, cannot log in, and keep every record. **Add old batches** brings in cadets from before the portal: only the batch year
and names are needed, typed or from Excel. Other columns are optional, and extra ones are kept as they are.

**New ANO:** the present ANO opens Settings, **Hand over to a new ANO**. The earlier login closes when the new ANO
chooses a password. If the earlier ANO is not available, run `npm run create-ano -- <new username>` on the server; it works the same way.

Marks are P (present), A (absent) and OD (on duty, for example at a camp).
OD does not lower the attendance percentage. It gives no parade points: the cadet gets the points of the camp instead.

Settings for the server (environment variables): `PORT`, `DATA_DIR`, and `HTTPS=1` with `TRUST_PROXY=1`
when it runs behind an https proxy. **Do not put real cadet data on a public site without https.**

All records live in `data/`. Never commit or share that folder. `npm run backup` copies it to `backups/`,
even while the portal is running. To restore, stop the portal and copy a backup's contents into an empty `data/`.

## Code
- `src/rules.js`: points, training years and camps attended. Start here.
- `src/db.js`: tables. `src/routes/`: pages. `public/`: styles and small conveniences.
- `public/typed-dates.js`: reads typed dates.
- `npm test` runs the tests. `docs/design.md` explains the decisions.
