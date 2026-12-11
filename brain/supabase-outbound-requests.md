# Outbound requests from Supabase

- `pg_net` (the database's `net.http_post`) **follows redirects** and has no option to stop it. It also can't see
  where a name resolves. Never post to an address a user typed straight from the database: a public https address
  can redirect to an internal one. Checked live on 11 Dec 2026 with a 307 from httpbin: the body came back from the
  redirect target.
- User-supplied webhooks (work orders) go through the `hook-relay` Edge Function (`supabase/functions/hook-relay`):
  the database queues the request in `monitor_hook_outbox` and posts only the row id. The relay checks every resolved
  address is public (`address.js`, tested in `monitor/hook-address.test.mjs`) and fetches with `redirect: 'manual'`.
- Chat hooks still go straight from the database because their hosts are pinned to Slack, Google and Microsoft.
- A live test of the relay: queue rows in `monitor_hook_outbox`, post `{id}` to the relay URL in Vault
  (`hook_relay_url`), then read `status` and `error` on the rows. `localhost.localstack.cloud` is a public name that
  resolves to 127.0.0.1, useful for checking the private-address refusal. Delete the test rows after.
