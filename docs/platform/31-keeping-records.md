# Keeping records for real sites

Quotes, customers, stock, Planning, People, Quality and the job record work in the demos. For real sites they are built and switched off. This is how to switch them on, how to back them up, and how to go back.

**State on 1 January 2027:** ready, off. One connected site, no records kept yet.

## What has been proven

`npm run check:real-db` runs the real pages against a real Postgres made from the files in `supabase/`. It runs on GitHub with every push to a work branch. All of it is simulated work.

- One CNC machine that sends nothing and one robot arm: from an empty site to an order quoted, planned, worked, held, cleared, finished and sent.
- The same again as a manager, and the parts that are theirs as a technician and a viewer, at 1440 and 390 px.
- Everything is still there after a reload. Two people saving the same thing: the second is refused and told who changed it. A dropped connection is said, and nothing typed is lost.
- 50,000 stock movements and 50,000 checks: each page opens in about 2.5 seconds or less, with the database on the same machine.
- The owner's export holds every row. Deleting the site leaves none behind.
- A backup put into an empty database brings back every row, counter and rule.

Not proven: the live project with a real member signed in, a slow connection to it, and a restore inside Supabase itself.

## Before the switch

1. **A backup that runs without anyone remembering.** See below.
2. **The privacy notice matches.** `site/privacy.html` was rewritten on 1 January 2027 and covers kept records. It says a factory signs a data processing agreement first. When backups start, add how long deleted data stays in them.
3. **A written data processing agreement** with each factory, which the GDPR requires.
4. **The database change.** Done on 1 January 2027 (migrations `long_lists` and `activity_limit`).

## Switch it on

1. Check that these functions on the live database still match their files. They were put there on 1 January 2027 and matched:
   - `supabase/records.sql`: `monitor_record_most`, `monitor_save_record`, `monitor_read_records`
   - `supabase/activity.sql`: `monitor_activity_gate`, `monitor_log_activity`
   - `supabase/buying.sql`, and the newest `monitor_list_records` and `monitor_team_records` (`team.sql`)

   - `supabase/running.sql`, `monitor_report_step` and `monitor_list_steps` (`stepwork.sql`), put there on 2 January 2027

   `supabase/money.sql` and the newest `stepwork.sql`, `records.sql` and `team.sql` are not on the live database yet (slice 26 of the ledger).

   The live site doesn't call the new function until the next step is done.
2. In `.github/workflows/pages.yml`, give the `build` job this setting, above its `steps`, and change nothing else. The checks read it too, so they expect what was built. `test.yml` already runs every check both ways.
   ```yaml
   env:
     HALBERD_KEEPS: '1'
   ```
3. Push to `main`. The deploy stops by itself if a check fails.
4. Afterwards, signed in as the owner of a test site: add a material and receive some, reload, and see it there. Write a quote. Open People, Quality and Planning. Then ask the database how many records it has, and remove the test site.

The switch is for every site at once.

## Switch it off again

Take the setting out and push. The pages go back to saying that records are not kept for real sites yet. **The records stay in the database** and are there when it is switched on again. Nothing in the database has to be undone: the older pages work with the newer functions.

## Backup

| | Paid plan | By hand |
|---|---|---|
| Cost | $25 a month for the organisation, one small project included | Nothing |
| Taken | Every day, by Supabase | When someone does it |
| Kept | 7 days | As long as you keep the files |
| Lost at worst | One day's work | Everything since the last one |
| Also | The project is not paused, 8 GB of disk | The free plan pauses a project after a week without use, and has 500 MB |

Restoring to any minute is a paid extra, about $100 a month for 7 days. Prices and terms were read in Supabase's documentation on 1 January 2027; check them on its pricing page before buying.

**Recommended: the paid plan before the first real factory keeps records.** A count of stock or an accepted quote can't be worked out again. Take one by hand every month as well, and keep it somewhere that isn't Supabase: deleting a project deletes its backups.

### By hand

The live database is Postgres 17, so the tools must be version 17 or newer. Supabase's own command line tool brings the right version (it needs Docker). The connection string is under **Connect** in the dashboard. It holds the database password: keep it out of this repository and out of chat.

```bash
supabase db dump --db-url "$DB_URL" -f roles.sql --role-only
```

```bash
supabase db dump --db-url "$DB_URL" -f schema.sql
```

```bash
supabase db dump --db-url "$DB_URL" -f data.sql --use-copy --data-only
```

The three files hold customers' names and prices. Keep them encrypted, and delete old ones.

These files leave out four things, which have to be set up again after a restore:
- the three values kept in Vault for alert emails (see `supabase/README.md`)
- the timetable entry at the end of `alerts.sql`
- the trigger that makes a profile for a new account (`schema.sql`)
- the `hook-relay` function and the sign-in settings in the dashboard

### Restore

On the paid plan: **Database, Backups**, choose the day, and confirm. The site is down while it runs, and everything after that backup is lost. To keep what is there now, restore into a new project instead.

From files, into a new and empty project:

```bash
psql --single-transaction --variable ON_ERROR_STOP=1 \
  --file roles.sql --file schema.sql \
  --command 'SET session_replication_role = replica' \
  --file data.sql --dbname "$NEW_DB_URL"
```

Then set up the four things above, and change the project's address and public key in the site. Count the rows of `monitor_records`, `monitor_quotes` and `monitor_sites` in both before sending anyone to the new one.

**Practise it once** on a spare project before the first factory relies on it. What is proven here is that the data and rules survive a copy, not that these steps work inside Supabase.

**Who does it:** Halberd's owner. Nobody else has the database password.

## Known gaps

Each needs a design, so none was added here.

- **The copy can't be loaded back in.** An owner takes it, or deletes the site, on Your site's data (`#/site-data`). Putting a site back is a restore of the whole database.
- **A viewer still sees buttons they can't use** on some pages, such as Add a person and Read in results, under "You can look at this site but not change it". The database refuses them.
- **The planned finish counts only the cell that makes the parts.** Time at a machine before it is not in the date.
- **A customer's history shows the newest 300 orders** and doesn't say when there are more.
- **Once an order drops off the list, its checks read "Order no longer on the list"** on Quality: the name isn't kept with the check.
- **An order reported done but never marked finished** loses its count once ten newer plans are released.
- **The log of changes keeps the newest 1,000** on a site. Each record's own versions are all kept.
