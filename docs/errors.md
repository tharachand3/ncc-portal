# When something breaks

## What a person sees
A page that says what happened, a **code** such as `K7Q2M`, and whom to tell. The code leads to one line in the log.
When a script breaks in the browser, the same appears as a line at the top of the page, and the page stays as it is.

Whom to tell is set on the host's own page with two variables, never in the code, because the code is public:

- `SUPPORT_NAME`: a name, for example `Asha, III year`.
- `SUPPORT_CONTACT`: a phone number, an email address, or both with a comma between them.

Only people who are logged in see the contact. Everyone else is sent to the ANO.

## What the log says
Each fault is one line of JSON. Railway reads `level` from it, so it is found with the filter `@level:error`, or with `@event:portal_error`.

```json
{"level":"error","message":"Portal error K7Q2M: TypeError, Cannot read properties of undefined (reading 'id') at src/routes/camps.js:81, on POST /ano/camps/:id/edit","event":"portal_error","ref":"K7Q2M","time":"2027-01-01T16:05:09+05:30","side":"server","page":"POST /ano/camps/:id/edit","status":500,"who":"ano","kind":"TypeError","code":"","what":"Cannot read properties of undefined (reading 'id')","where":"src/routes/camps.js:81 < src/db.js:251","version":"5f7c427"}
```

| Part | What it is |
|---|---|
| `ref` | The code on the page. |
| `time` | In Indian time. |
| `side` | `server`, or `browser` when a script broke in someone's browser. |
| `page` | The address, with every number written as `:id` and every unknown word as `:other`. Outside a page it says what was going on, such as `the daily copy`. |
| `status` | 500 for a fault, 507 when the storage is full, 0 when no page was asked for. |
| `who` | `ano`, `helper`, `cadet`, or empty for someone who is not logged in. |
| `kind`, `code`, `what` | The kind of fault, and its words only if they cannot hold anything private. |
| `where` | The file and line, the innermost first. Open it on GitHub at `version`. |
| `test` | `true` for a test alert from the Help page. |

**What is not in it:** names, logins, numbers, or anything that was typed. The hosting company keeps the log, and others than the ANO read it.
A test types a made-up name everywhere, breaks the portal and looks for that name in the log.

**What is not logged:** a wrong password, a page that does not exist, a form that was refused, an upload that the network cut off. Those are not faults
of the portal. If they were logged, the real ones would drown in them.

Anyone can send something to `/help/problem`, where browsers report. So it takes only a known file, numbers and known words, and at most 30 lines an hour.

## The other log lines
`level` is `error` only for the lines above. The portal also says when it starts, and when it copies the records before an update.
A line that is an error but has no `event` comes from Node or the host itself, for example when the memory is full.

## What the log cannot say
If the whole portal is down, it writes nothing. The host shows that: the deployment reads Crashed, or `/health` does not answer `ok`.

## Finding a fault
1. Search the log for the code.
2. Open `where` at that `version`.
3. Write a test that does what `page` says and watch it fail. Only then correct the code. The test stays, so the same fault cannot come back unseen.
