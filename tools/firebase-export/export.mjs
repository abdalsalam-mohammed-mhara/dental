// Export one organization of the OLD React + Firebase dental app to a JSON file that
// `php artisan legacy:import-firebase` understands (format "firebase-dental-v1").
//
//   cd tools/firebase-export && npm install
//   node export.mjs --key=path/to/service-account.json --org=<firestore orgId> --out=export.json
//
// Read-only: it only lists documents. The service-account key is the project owner's own
// credential (Firebase console → Project settings → Service accounts); never commit it.
import { readFileSync, writeFileSync } from 'node:fs';
import admin from 'firebase-admin';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
if (!args.key || !args.org) {
  console.error('Usage: node export.mjs --key=service-account.json --org=<orgId> [--out=export.json]');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(readFileSync(args.key, 'utf8'))) });
const db = admin.firestore();
const COLLECTIONS = ['patients', 'products', 'invoices', 'expenses', 'appointments'];

// Firestore Timestamps → ISO strings; everything else as is.
const plain = (v) => {
  if (v instanceof admin.firestore.Timestamp) return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
};

const dump = async (ref) => {
  const out = {};
  for (const name of COLLECTIONS) {
    const snap = await ref.collection(name).get();
    out[name] = snap.docs.map((d) => ({ ...plain(d.data()), id: d.id }));
  }
  return out;
};

const orgRef = db.collection('organizations').doc(args.org);
const branches = [];
for (const b of (await orgRef.collection('branches').get()).docs) {
  branches.push({ id: b.id, name: b.data().name || '', collections: await dump(b.ref) });
}
// The old app fell back to org-level collections when no branch was active.
const orgLevel = await dump(orgRef);
if (Object.values(orgLevel).some((list) => list.length)) branches.push({ id: '_org', name: '', collections: orgLevel });

const out = args.out || 'export.json';
writeFileSync(out, JSON.stringify({ format: 'firebase-dental-v1', exported_at: new Date().toISOString(), source_org: args.org, branches }, null, 1));
for (const b of branches) {
  console.log(`${b.name || b.id}: ` + COLLECTIONS.map((c) => `${c}=${b.collections[c].length}`).join(' '));
}
console.log(`Written ${out}`);
process.exit(0);
