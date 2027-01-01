// Collects the numbers for the report: node numbers.js unit-tests.txt, where that file is what "node --test --experimental-test-coverage" said.
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const said = fs.readFileSync(process.argv[2], 'utf8');
const [, lines, branches] = said.match(/all files\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)/).map(Number);
const scripts = Object.values(JSON.parse(fs.readFileSync(path.join(here, 'report/coverage.json'), 'utf8')));
const all = scripts.reduce((n, x) => n + x.lines, 0);
const browser = Math.round((scripts.reduce((n, x) => n + x.lines - x.missed.length, 0) / all) * 1000) / 10;
// On 31 December 2026, before this round of tests: 143 unit tests and nothing in a browser.
const cover = [['Lines on the server', 99, Math.floor(lines * 10) / 10], ['Decisions on the server: each "if", both ways', 90.6, Math.round(branches * 10) / 10], ['Lines that run in the browser', 0, browser]];
fs.writeFileSync(path.join(here, 'report/numbers.json'), JSON.stringify({ unit: Number(said.match(/ℹ pass (\d+)/)[1]), cover }));
