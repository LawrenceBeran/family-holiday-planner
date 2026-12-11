// Makes a consistent copy of the live database, safe while the app is running.
// Usage: node scripts/backup.mjs [destination]
import Database from 'better-sqlite3';

const src = process.env.DATABASE_PATH ?? 'data/planner.db';
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const dest = process.argv[2] ?? src.replace(/\.db$/, '') + `-backup-${stamp}.db`;
const db = new Database(src, { readonly: true, fileMustExist: true });
await db.backup(dest);
db.close();
console.log(`Backed up ${src} to ${dest}`);
