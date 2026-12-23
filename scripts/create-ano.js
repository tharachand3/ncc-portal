// Creates the ANO's login, or gives that login a new temporary password.
// Usage: npm run create-ano -- <username>
import { get, run } from '../src/db.js';
import { hashPassword, tempPassword, setPassword } from '../src/auth.js';

const name = (process.argv[2] || 'ano').trim();
const password = tempPassword();
const hash = await hashPassword(password);
const u = get('SELECT * FROM users WHERE username = ?', name);
if (u && u.role !== 'ano') { console.error(`${name} is a cadet's login. Choose another name.`); process.exit(1); }
const earlier = !u && get("SELECT username FROM users WHERE role = 'ano' AND must_change = 0");
if (u) setPassword(u.id, hash, true);
else run("INSERT INTO users (username, password_hash, role, replaces) VALUES (?,?,'ano',?)", name, hash, earlier ? 1 : 0);
console.log(`${u ? 'New password for' : 'Created'} ANO login\n  Username: ${name}\n  Temporary password: ${password}\nThe portal asks for a new password at first login.${earlier ? `\nThe earlier ANO login (${earlier.username}) closes at that moment.` : ''}`);
