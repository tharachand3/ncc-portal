# How the portal is tested

There are two kinds of tests. Both use made-up names only and never touch the real portal.

| What | Where | How to run it |
| --- | --- | --- |
| Unit tests: the rules, the pages and the saves, without a browser | `test/` | `npm test` |
| Browser tests: the portal used like the ANO, a helper and a cadet | `browser-tests/` | `cd browser-tests`, then `npm install`, `npx playwright install chromium` and `npm test` |

The browser tests have a folder and packages of their own, so the portal itself needs nothing new. Every test starts from the same small
unit of 12 made-up cadets, on a phone (390 wide) and on a computer (1280 wide). A test also fails when the browser reports a fault that
the test did not expect, when the portal logs one, or when a page is wider than the screen.

After a run there are two reports in `browser-tests/report/`:

- `phone/index.html` is easy to read on a phone. It shows every use case with the pictures taken on the way.
- `playwright/index.html` is Playwright's own report. For a test that fails it also keeps every step, to look at one by one.

On GitHub both kinds run on every push, and there in Safari's engine too. The unit tests run there a second time with the variables of the real host set, because the host runs them as well and stops a release when one fails. The reports are kept with each run for two weeks.

To measure how much of the browser scripts is tested: `COVERAGE=report/coverage npx playwright test`, then `node coverage.js`.

## Which test catches what

- **A unit test** checks one rule at a time, in milliseconds. It is the place for sums, dates and odd values: does 2 to 6 count as two parades?
- **A browser test** checks the way from one page to the next. "Password saved" was written correctly and sent correctly, and still nobody ever saw it, because a page in between used it up. Only a test that walks the whole way can notice that.
- **A crawl** opens every page with the longest and oddest content and measures it. It finds what nobody thinks of writing a test for.
- **The same tests in another browser** show what was only luck in the first. In Safari's engine the scripts came in another order, and that is how the three faults of a weak network below were noticed.
- **A log with an alert** catches the rest: what real people do on real phones that no test thought of.

## What the tests found

- **Delete could delete without asking first** On a weak network the page is there before its script, and the question came from the script. Now a page of the portal asks it when the script has not. *The tests in Safari's engine*
- **The Menu button did nothing when one of two scripts was lost** The page waited for a script that reads dates, and everything after it stopped. Now it does without. *The tests in Safari's engine*
- **The password box let go of the keyboard in the middle of a word** On a slow network the script came while someone was typing, and moved the box. The next letters went nowhere. *The tests in Safari's engine*
- **A camp photo opened larger than the screen** A rule against strangers' styles also stopped the browser from fitting a photo. *Browser test*
- **A lone 0 stood inside the form for changing a parade** Nobody could see it, but it does not belong there. *Free website tester*
- **"Password saved" was never shown** The same happened to the welcome with the username on the first day. A page in between used the message up. *Browser test*
- **A slip in a date made a camp last a year** "19 jan" as the last day of a camp that begins on 21 January was read as the January after. *Browser test*
- **The menu covered the whole page** On a phone, when a script did not load, the open menu stuck to the screen and nothing under it could be tapped. *Browser test*
- **Log out could not be reached on a small phone** The open menu was taller than the screen and did not scroll. *Browser test*
- **The no-internet page stayed up after the portal was back** It waited for the phone to say that it is online, and a phone never says that the portal is. *Browser test*
- **Without internet, nothing seemed to happen in the app** The line that says why stood under the open menu, out of sight. *Looking at the pictures*
- **A heading showed through the bar with the Save button** The bar was too transparent to read on some pages. *Looking at the pictures*
- **A long word or web address pushed pages wider than the phone** Seen on announcements, camps, documents and the list on Home. *Crawl*
- **Three pages did not fit a screen of 320** The old batches, completing a batch and the certificates. *Crawl*
- **Some days of the calendar were too pale to read** Today's own number, and the days before and after the month. *Crawl*
- **Tables and lists had no name for people who listen to the page** And the word Calendar was read as part of the name of every date box. *Crawl*
- **The pages said "green button"** The buttons have been black since the new look. *Crawl*
- **A form sent without its content broke the page** Robots do this every day, and each time it would have raised an alert. *Ten thousand odd requests*
- **An upload cut off by the network was shown as a fault of the portal** It now says that the file did not arrive completely, and nothing is kept. *Ten thousand odd requests*
- **A damaged hidden box in a form broke the save** It is ignored now. *Ten thousand odd requests*
- **A wrong address was blamed on the server** An address with a mistake in it now says so. *Ten thousand odd requests*
- **An emoji cut in half by the length limit** The name was saved, but the page said that nothing was saved. *Unit test*
- **A name that nobody can see was accepted** For example, a name made only of invisible letters. *Unit test*
- **Names beyond 400 in one list were dropped without a word** Now nothing is saved, and the page says why. *Unit test*
- **Long confirmations were lost** A browser throws away a message of more than about 4,000 letters, and one Tamil letter counts as nine. *Unit test*
- **"1 cadets", "1 points", "1 days"** One is written as one now. *Unit test*
- **A stored file that is gone was shown as a wrong address** It is reported as a fault now, because a record is missing. *Reading the code*
- **A failed daily copy left no trace** It goes into the log now, like a backup download that breaks off. *Reading the code*
- **The release check failed at night** One backup test used London's date, so between midnight and 5:30 am a release would have been refused. *Running the tests on eight other dates*

## What free website testers say

Asked on 1 January 2027 about the public pages of the demo, which runs the same code. They only see pages that need no login, so the HTML checker was also run here on all 61 pages.

- **Google PageSpeed Insights: 100 of 100** For speed, accessibility and good practice, for the login page and the page with the steps, on a slow phone with 4G. Its mark for search engines is 54, because the portal asks Google to stay away. That is meant.
- **WAVE: no errors** Neither in contrast nor in names for people who listen to the page.
- **Mozilla HTTP Observatory: A+** It looks at the security rules the portal sends with each page.
- **Security Headers: A+** It was A until the portal also said that it never needs the camera, the microphone or the place.
- **W3C HTML checker: one mistake on 61 pages** The lone 0, now gone. Its website wanted proof that a person is asking, so the same checker ran on our own computer.

Left as it is: Google would save a tenth of a second if the styles came inside the page. They stay in a file of their own, so the rule against strangers' styles can stay strict.

## What is not tested

- **A real phone in a hand** The browser behaves like a phone in size and touch, but the camera, the keyboard and a slow phone are not part of it. Ten minutes on your own phone finds what no test here can.
- **The real portal and its records** All tests run on made-up copies. The release, the backup on Railway and sir's own data are checked by hand.
- **Many people at once** Two people saving together is tested. Two hundred cadets opening the portal in the same minute is not.
- **Printed pages** Whether a list looks right on paper has to be looked at once.
