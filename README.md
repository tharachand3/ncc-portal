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
This is for your own computer. The first command prints a temporary password. Run it again if the ANO forgets theirs.
On a hosting service use the setup page instead, see below.
Then log in and:

1. **Cadets, Add or edit names**: type or paste names. New cadets do not need a regimental number yet;
   they log in with a temporary ID like `NCC2026-014`, which keeps working after the number is added.
2. **Schedule, Plan parades**: type dates like `8 aug, 12 aug 2-6, 15 to 20 aug`, or tap days.
3. **Schedule, Full calendar**: parades, events and camps month by month, for the ANO and for each cadet. Home shows this month and the next.
   Download it as a PDF laid out like the college calendar, or as Excel.
4. **Camps, Announce a camp**: type `8 to 17 aug` in the first box and both dates are filled. For a camp not in the list, choose **Type a new name** there itself.
5. **Attendance register** and **Points and ranks**: one batch, or all current batches together, SD, SW or both, on the screen and in Excel.
   **See ahead** in the register shows each cadet's percentage before the parades are held, and how many each one must attend. It never saves a mark.
6. **Helpers**: let a senior cadet do some entry work until a date you choose.

When a batch finishes its three years, open **Previous cadets, Complete a batch**. Nothing is deleted: they stop being
current, cannot log in, and keep every record. **Add old batches** brings in cadets from before the portal: only the batch year
and names are needed, typed or from Excel. Other columns are optional, and extra ones are kept as they are.

**Username and password of the ANO:** both can be changed any time, in Settings and in the menu. The records are tied to the login itself, not to its name.

**New ANO:** the present ANO opens Settings, **Hand over to a new ANO**. The earlier login closes when the new ANO
chooses a password. If the earlier ANO is not available, run `npm run create-ano -- <new username>` on the server; it works the same way.

Marks are P (present), A (absent) and OD (on duty, for example at a camp).
OD does not lower the attendance percentage. It gives no parade points: the cadet gets the points of the camp instead.

### On a phone, as an app
Open `/app` on the portal. It shows how to put the portal on an Android phone or an iPhone, with its own icon and in full screen. It is the same website, so it is
always the newest version and nobody has to update it. It needs internet, keeps no records on the phone, and says plainly when something could not be saved.

### When something breaks
The page shows a short code and whom to tell. The same code stands in the server's log, on one line with the time, the page and the place in the code,
and without any name or login. A script that breaks in someone's browser is reported the same way. `docs/errors.md` explains the log line by line.
The ANO can send a test alert from **Help**. Whom to tell is set on the server, never in the code: `SUPPORT_NAME` and
`SUPPORT_CONTACT` (a phone number, an email address, or both with a comma). Only people who are logged in see it.

Settings for the server (environment variables): `PORT`, `DATA_DIR`, `SETUP_KEY`, `SUPPORT_NAME`, `SUPPORT_CONTACT`, and `HTTPS=1` with `TRUST_PROXY=1`
when it runs behind an https proxy. **Do not put real cadet data on a public site without https.**

### On a hosting service
The host must have lasting storage (Railway calls it a volume). On Railway the portal keeps its records there by itself,
and does not start if there is no volume.

1. On the host's own page, set `SETUP_KEY` to a secret of 12 or more letters. Do not send it in a chat.
2. Open `/setup` on the portal. Type the key, and let the ANO choose a username and password. No one else sees the password.
3. The key works once. If the ANO forgets the password later, set a new `SETUP_KEY` and open `/setup` again.

See `docs/first-day.md` for the first day, step by step.

### Backups
All records live in the data folder. Never commit or share it. The portal copies them to `backups/` inside that folder once a day
when it is used, and before each new version starts. **These copies are on the same disk**, so the ANO should also download one every
week: Settings, **Backups**. The same page puts a copy back, also on a brand new server. `npm run backup` makes a copy from the command line.

### Updating a portal that is in use
- `main` is for work. The real portal follows the branch `live`, so a push to `main` never touches it.
- Try the change with `npm test` and `npm run demo` first. Then move `live` forward: `git push origin main:live`.
  If the host does not start on its own, press Deploy there.
- The host runs `npm test` while it builds. If one test fails, the new version is not used and the old one keeps running.
- To go back, open the host's list of deployments and roll back to the last good one, then revert the commit. The records stay as they are.
- `scripts/day-one.js` lives through a first day with made-up cadets on an **empty** portal. Use it to prove a new server.
- Only add columns and tables. A change that removes or reshapes one needs a step in `upgrade()` in `src/db.js`.

## Code
- `src/rules.js`: points, training years and camps attended. Start here.
- `src/db.js`: tables. `src/backups.js`: copies and going back to one. `src/routes/`: pages. `public/`: styles and small conveniences.
- `public/sw.js`: the page shown without internet. `public/phone-app.js`: what the installed app does by itself. `src/routes/phone.js`: its name, icons and install steps.
- `public/typed-dates.js`: reads typed dates. `src/calendar.js`: the calendar. `src/forecast.js`: attendance ahead. `src/pdf.js`: writes a table as a PDF.
- `src/errors.js`: the lines in the log. `public/report.js`: tells the server when a script breaks in a browser.
- `npm test` runs the unit tests. `browser-tests/` uses the portal in a real browser and takes pictures on the way. GitHub runs both on every push.
  `docs/testing.md` says what each kind catches and what is not tested. `docs/design.md` explains the decisions.
