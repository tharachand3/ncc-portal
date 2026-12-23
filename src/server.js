import { app } from './app.js';
import { PORT, DEMO } from './config.js';
import { hasAno } from './auth.js';

app.listen(PORT, () => {
  console.log(`NCC portal is running at http://localhost:${PORT}`);
  if (!hasAno()) console.log(DEMO ? 'No demo data yet. Run: npm run demo:reset' : 'No ANO account yet. Run: npm run create-ano');
});
