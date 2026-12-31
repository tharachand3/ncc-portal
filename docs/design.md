# NCC Portal, SASTRA SRC: design

Date: 22 December 2026. Status: first version.

## Why
The ANO keeps attendance, points, ranks, camp details and documents on paper. This portal
replaces that work. It starts as a personal, open source project. If the ANO likes it after
using it, the college may adopt it and connect MIS later. Nothing depends on MIS today.

## Look
- Times are quiet: plain text with one or two small stripes (1 or 2 parades) and at most a pale tint. No solid colour blocks; the Cadets page is the model. Strong red is only for warnings, absence and low attendance.
- Lists of dated things start with the day block (`dayBlock`), then the time (`slot`). Do not write dates inside sentences in a list.
- Ink (#1d1d1f) and white do the work: the main button is ink, others are white pills. The NCC red, navy and sky appear only as accents: the faint colour wash behind the page, the Today panel's glow and the brand mark.
- The menu and the save bar are frosted glass over that wash. Browsers without blur get solid white.
- Corners: 14px for cards, 20 to 24px for the large panels, fully round for buttons, tags and tabs. Shadows are set once in `style.css` (`--raise`, `--lift`).
- Today is marked in red, as on a calendar. Pages rise in briefly; nothing moves for people who ask for reduced motion.

## Who
- **ANO**: runs everything.
- **Cadet**: sees only their own record. Can answer camp willingness and upload own camp photos.
- The Dean has no login; formal permission stays on paper.

## Rules (all changeable by the ANO in Settings)
- Parade: 1 point each. Every 2 hours counts as one parade, so 4 to 6 pm = 1 parade and 2 to 6 pm = 2 parades.
  *Two points for 2 to 6 is an assumption*; the count can be edited on every parade.
- Event or duty: 1 point.
- CATC 10, NIC/BLC/TSC selection/trek 12, other state/AAC/IGC/adventure 15, cadre 5.
- A camp is a camp: every type counts. Pages show who has been to one and who has not. There is no B or C certificate rule.
- The ANO can create named points in Settings (for example Blood donation) and choose them for an event. They get their own column in the rank sheet. Removing one that was used only takes it off the list.
- Year I/II/III comes from the batch year and the academic year start month (June).
- Ranks are never automatic. The site sorts by points; the ANO chooses.
- An issued rank list is a frozen copy. Later changes do not alter it.

## New look (26 December 2026)
A calmer, product-like look in place of the beret-green frame. Only `style.css` changed; every page, form and rule works as before.

## Changes after first feedback (22 December 2026)
- Leave is gone. Marks are Present, Absent and OD. OD counts as present in the
  percentage but earns no parade point: the cadet gets the points of the camp type instead (CATC, RDC and so on). Cadets away at a camp start as OD.
- Recruits join in August but numbers come around November or December, and some drop out before then.
  So a number is optional, cadets get a temporary ID, and the names sheet handles dropouts.
- Parades are planned a semester at a time by typing or tapping, mostly 4 to 6 or 2 to 6.
- The ANO can lend schedule, attendance or names work to a cadet until a date. Every save is listed.
- Lists show SD and SW separately, but it is one platoon under one ANO.

## Calendar and quicker work (28 December 2026)
- One calendar shows parades, events and camps. It is the planner's own small month, so there is nothing new to learn. A cadet sees only what is meant for them.
- The PDF follows the college calendar: date, day and a column for each batch, with Saturdays, Sundays and camps shaded. It is written by `src/pdf.js`, because
  a PDF package would be a large addition for one table.
- Ranks are still issued for one batch at a time. The view of all batches is only for comparing, so it has no rank boxes.
- Attendance ahead is a calculation on the planned parades, never a mark. Parades during a camp a cadet is selected for count as OD.
- Both browser scripts load with the same version number. Earlier a browser could pair a new `app.js` with an old copy of `typed-dates.js` and run neither.
- A month in the address must be a real one from 2000 to 2099. Two odd ones used to keep the server busy without an end.

## Saves that never undo or repeat (31 December 2026)
- Two people can have the same page open, such as one for SD and one for SW. A form carries what it showed when it was opened. When it
  comes back, boxes nobody touched keep the value they have by then, and what was changed on the page wins. Refusing the second save was
  the other choice, but then a helper on the parade ground would have to mark everyone again. `src/saves.js` does this for every form that changes something.
- Every form that adds something has its own number. The same form with the same content is saved once, however often the button is pressed.
  Going back, changing something and saving again is a new save.
- Pages with new passwords have their own address for half an hour, only for the ANO and only in memory. Loading one again shows it again, and makes nothing new.
- A button says what it does, and the form sends that: cancel, or put back. Turning the present state over goes wrong when two people press it.
- When the login ends while someone is typing, the page says that nothing was saved and offers to save it after logging in again.
- A restore starts the portal again within seconds, even when the phone loses the network. A copy left waiting would be put in place at some later
  start and take away everything entered until then.
- Only the day a copy was made counts as the last backup, not the day an old copy was downloaded.
- What cannot be true is refused where it is typed: a year such as 0226, a batch that has not begun, a cadet born this year, a camp closed with no one ticked.

## The portal as an app on a phone (31 December 2026)
- It is the same website, installed from the browser (a "progressive web app"). A second app for Android would have to be kept in step with the
  website, and a store app costs money and waits for a review at each change. This one is free and has nothing to update: every page comes from the server.
- What a store app would add: a place in the store, and an install without steps on an iPhone. If the college wants that later, the same website can be wrapped for the store.
- **No page and no record is kept on the phone.** Phones are shared, and a kept page would still be there after Log out. The price is that nothing
  opens without internet. `public/sw.js` only shows a plain page then. It also cannot bring back an old version, because it holds none.
- The app has no Reload, no loading line and, on an iPhone, no way back from a file. `public/phone-app.js` does those things. It is loaded only in the
  installed app, so the website in a browser works as before.
- Before a form is sent, the app asks `/health` whether the portal answers. If not, the page stays with everything typed on it and says that it is not saved.
  Sending saves later by itself was the other choice, but then someone else could have changed the same record, and a save would look done when it was not.
- Coming back to the app after ten minutes loads the page again, so yesterday's page is not read as today's and a new version comes in. Never when something is half typed,
  never the page with new passwords, and only when the portal answers.
- When the login ended while typing, the login is on that same page. It used to open a second tab, which an installed app does not have.
- The icon is the portal's own three stripes, not the crest of the NCC or the college. The demo is called "NCC demo", so the two are never mixed up on one phone.
- A change of the app's name or icon needs a yes from each person on Android, and a new install on an iPhone. So do not change them without a reason.
- To take the file beside the pages away again, replace what `/sw.js` gives with one that unregisters itself. Only deleting it would leave it on phones for a while.

## Previous cadets and a new ANO (23 December 2026)
- Cadets are never deleted. `active = 0` with `left_why` completed or left moves them to Previous cadets; it can be undone.
- `final_rules` keeps the point values of the day they finished, so new rules in Settings never change an old total.
- Forms offer only batches with current cadets. The register and points sheet still open for a completed batch, read only.
- Records belong to the unit. A handover makes a new ANO login, and the earlier one closes at its first use.

## Approaches considered
1. **One website with its own database (chosen).** Runs on any one computer or college server.
2. Hosted cloud backend. Faster, but private documents sit with an outside company.
3. Google Sheets and Forms. Fastest, but weak on private logins and camp pinning.

## How it is made
Node.js, Express, the SQLite database built into Node, and server-rendered pages. There is no
build step. All data is in one folder, so backup is copying a folder. About 75 to 225 cadets is
far below SQLite's limits. Query code is separate from pages so an app API can be added.

## Privacy
- Cadet documents are visible to the ANO only. Camp photos are visible to that cadet only.
- Demo data is made up. Real data must never be committed (`data/` is ignored by git).

## Real use on a server (27 December 2026)
- Code and records are kept apart. The code is replaced at each update; the records stay on the host's lasting storage.
- The first ANO login is made on `/setup`, which needs a key that only the owner of the server can set. A temporary password would have
  to travel through a chat or a log. This way the ANO's password is known only to the ANO.
- Copies share uploaded files with the originals through hard links, so fourteen daily copies fit on a small disk.
- Going back to a copy happens when the portal starts, before the database is opened, so nothing can write to it half way.
- The login page says it is not an official website. That line goes only when the college approves.

## Not in this version
MIS connection, an app in the Play Store or App Store, work without internet, SMS or email alerts, Dean login, online document signing.
