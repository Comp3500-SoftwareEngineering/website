# Preview router

Serves each Cloudflare preview of the site on our domain:

`https://<name>-dev-store.4realcomputer.com` shows `https://<name>-website.ummit.workers.dev`.

`<name>` is the branch name in lower case with every other character turned into `-` (`feat/website-compliance` becomes `feat-website-compliance`), or the 8-character Cloudflare deployment id. The branch name follows the newest build. An id is one fixed build that never changes, and it is not a git hash.

## Set up once

1. Cloudflare Dashboard, `4realcomputer.com`, DNS: add an `A` record, name `*`, address `192.0.2.1` (a placeholder: the Worker answers, nothing connects to it), proxied (orange cloud). Records with their own name, such as `store`, are not affected.
2. In this folder:

   ```sh
   bunx wrangler@4.164.0 login
   bunx wrangler@4.164.0 deploy
   ```

Previews are public. Put Cloudflare Access in front of the route to restrict them.
