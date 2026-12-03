# Local API checks

These scripts drive a running copy of the app against a throwaway Postgres. They never touch production.

## Set up (once per machine)

1. Install `embedded-postgres@17.5.0-beta.15` in a scratch folder and start it on port 54329 with user and password `test`, then create the `herdhub` database. (The full method is in the vault: Platform.md, Gotchas, "Full-stack local test with a real database".)
2. Copy the tracked files to a scratch folder (`git ls-files -z | xargs -0 -I{} rsync -R "{}" <scratch>/app/`), run `npm ci` there, and start the app from that copy (the repo itself has no `node_modules`). Run the scripts from `<scratch>/app/tests/local/` so `test-signup.js` finds `../../routes/auth`:

   ```bash
   NODE_ENV=development PORT=8790 DATABASE_URL=postgres://test:test@localhost:54329/herdhub JWT_SECRET=local-test STORAGE_PROVIDER=local node server.js
   ```

   All migrations run on start.

## Run

Each script expects a clean `listings` table, because some of them count results. Clear it between scripts:

```bash
node -e "const {Pool}=require('pg');const p=new Pool({connectionString:'postgres://test:test@localhost:54329/herdhub'});p.query('DELETE FROM listing_photos; DELETE FROM messages; DELETE FROM listings;').then(()=>p.end())"
```

| Script | Covers |
|---|---|
| `test-core.js` | Burger post, Mark Sold, Relist, Delete, one free featured trial at a time, Prime approval |
| `test-form.js` | Listing form fields, ZIP lookup, contact preference, photo order |
| `test-signup.js` | Short sign-up, sign-in messages, phone saved from the listing form |
| `test-f2t.js` | Buy Beef and Processors: fields, required picks, plans, editing, renew |
| `test-f2t2.js` | Farm to Table homepage rows, Prime placement, Recent Listings, browse filters |
| `test-rent.js` | Bulls for Rent: the acknowledgment on posting and inquiring, fields, editing, lease template |
| `test-bulltype.js` | Bull type on Bulls and Bulls for Rent: saving, editing, other categories ignored, browse filter |
| `test-rent2.js` | Bulls for Rent homepage row (Ribeye, then Sirloin first) and browse filters: breed, lease length, hauling, state |
| `test-samples.js` | Sample listings: admin preview, load (fetches the real Pexels photos, needs the network, about a minute), refusing a second load, the sample account (no sign-in, no reset), real listings first in every sort, no samples in the Prime/Choice ad columns, no contact or phone, counts, noindex on shared links, one-button removal with photo files. Run it with `UPLOAD_DIR` set to the server's upload folder so it can check the files are gone |

`test-f2t2.js`, `test-rent2.js` and `test-samples.js` check the homepage, which the server caches for 5 minutes: restart the server before each.

To see uploaded photos in a browser on the local copy, the server serves `/uploads` from `public/uploads`, not `UPLOAD_DIR`: link one to the other (`ln -s <UPLOAD_DIR> <scratch>/app/public/uploads`).

Each prints its checks and ends with `N passed, M failed`.
