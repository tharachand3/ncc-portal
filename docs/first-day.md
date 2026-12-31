# First day with the real portal

## Before sir opens it (you, on the phone)
1. On Railway, open the project, then the service **ncc-portal**, then **Variables**. Give `SETUP_KEY` a secret of 12 or more letters and deploy the change. Do not send it in any chat.
2. Open the portal's address. It says that the portal is new.
3. Sit with sir. Press **Set up the ANO's login** and type the setup key yourself.
4. Give sir the phone. He chooses his own username and password. You should not know them.
5. Empty `SETUP_KEY` again. It works only once, but a secret that is not needed should not be kept.
6. Put the portal on his phone: open the portal's address with `/app` after it and follow the steps there. He logs in once more in the app if it is an iPhone.

## Sir's first day
1. **Names:** Cadets, Add or edit names. Begin with one batch. Only the name is needed.
2. **Parades:** Schedule, Plan parades. Type dates like `8 jan, 12 jan 2-6`.
3. **Attendance:** on parade day, open Home and press Take attendance. Keep the paper register too, until both agree for a few weeks.
4. **Logins for cadets:** only when sir is happy with it, and with two or three cadets first. Cadets, Make their logins, then print the page. It is shown once. Each cadet gets a username and a temporary password, and chooses their own password at first login. If one forgets it: open the cadet's page, Give a new password.
5. **Backup:** every week, Settings, Backups, Download a copy now. Home reminds him.

Begin with names, department and regimental numbers. Add phone numbers, addresses and medical papers only if they are really needed there.

## What sir has to decide
- Is he fine with the records being on a hosting company's server outside the college?
- Who may see them? The owner of the hosting account can reach everything on the server, so that is you as well.
- Does the college have to approve before anyone calls it official? Until then the login page says that it is not.

## If something goes wrong
- **A wrong entry:** correct it on the same page. For a big mistake: Settings, Backups, Go back to this.
- **An update breaks a page:** go back to the earlier version of the code. The records are kept apart and stay.
- **Sir wants another username or password:** Settings, Change username, or Change password in the menu. He can do it as often as he likes, and no record changes.
- **Sir forgets his password:** set a new `SETUP_KEY` and open `/setup` again.
- **The server is lost:** start a new one and put back the last downloaded copy. Without a download, nothing is left.

## If sir asks
- **Who can see the records?** Sir sees everything. A cadet sees only their own page. A helper sees only the work sir gives, until the date he chooses. Whoever owns the hosting account can reach the server.
- **Where are they?** On a hosting company's server, on storage of their own. Visits are encrypted. Check the region on the host's page.
- **Has that company ever been attacked?** Look it up before you answer, and say it plainly. Railway had a break-in in October 2026 in which some customers' secret settings were read. That is one more reason to keep only what is needed, and to empty `SETUP_KEY` after use.
- **What if you leave?** Settings, Hand over to a new ANO covers sir's side. The hosting account has to be handed over too.

## Why it works
- **Demo and real copy:** both run the same code. The demo writes to a disk that is thrown away. The real copy writes to lasting storage, which is not replaced when the code is.
- **What a backup test proves:** a backup is only a hope until it has been opened. `test/backups.test.js` downloads a copy, starts an empty portal, puts the copy back and logs in with the old password. If any part is missing, the test fails.
- **Why passwords are safe from us:** the portal keeps only a scrambled form (scrypt). It can check a password but cannot show it, so a forgotten one is replaced, never recovered.
