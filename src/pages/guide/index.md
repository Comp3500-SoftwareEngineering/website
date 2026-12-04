---
layout: ../../layouts/GuideLayout.astro
---

# Set up Google and email sign-in

Follow the steps in order. At the end of the local setup you can sign in at `http://localhost:4321` with a Google account or by email.

You need a Google account, a Supabase account, [Docker](https://docs.docker.com/get-docker/) with compose, [Bun](https://bun.sh) and an authenticator app.

**Never put the Google client secret or the Supabase secret key in the repository, and never send them to anyone.**

There are two setups. Open the one you need. **Local** runs everything on your computer. **Remote** puts it online, and uses the Google and Supabase projects made in steps 1 to 7.

<details>
<summary>Local: run it on your computer</summary>

## Step 1: Google project

<https://console.cloud.google.com/projectcreate>

1. Enter a name and press **Create**.
2. Open <https://console.cloud.google.com/auth/overview>, check that the new project is selected at the top, and press **Get started**.
3. Enter the app name and support email, and choose **External** as the audience.

## Step 2: Google scopes

<https://console.cloud.google.com/auth/scopes>

1. Press **Add or remove scopes**.
2. Tick only these three: `.../auth/userinfo.email`, `.../auth/userinfo.profile` and `openid`.
3. Press **Update**, then **Save** on the page.

## Step 3: Google test users

<https://console.cloud.google.com/auth/audience>

Under **Test users**, press **Add users**, enter the Google account you will sign in with, and save.

## Step 4: Supabase project

<https://supabase.com/dashboard>, then **New project**.

1. **Project name**: for example `4realcomputer-dev`.
2. **Database password**: press **Generate a password** and keep it in a password manager.
3. **Region**: Southeast Asia (Singapore).
4. Untick **Enable Data API** and tick **Enable RLS on new tables automatically**.
5. Press **Create new project** and wait until the status is **Healthy** (about 5 minutes).

In the address `supabase.com/dashboard/project/<ref>`, `<ref>` is your project code. Use it wherever `<ref>` appears below.

## Step 5: Google OAuth client

<https://console.cloud.google.com/auth/clients/create>

1. Application type: **Web application**.
2. **Authorized JavaScript origins**: `http://localhost:4321`.
3. **Authorized redirect URIs**: the line below, with no slash at the end.
4. Press **Create** and copy the client ID and client secret.

```
https://<ref>.supabase.co/auth/v1/callback
```

## Step 6: Add the client to Supabase

`https://supabase.com/dashboard/project/<ref>/auth/providers`, then **Google**.

1. Turn on **Enable Sign in with Google**.
2. Paste the client ID into **Client IDs** and the secret into **Client Secret**.
3. Leave the other two switches off and press **Save**.

Keep only Email and Google on this page. Do not turn on any other OAuth provider.

## Step 7: Other Supabase settings

1. `.../auth/url-configuration`: add `http://localhost:4321/login/` to **Redirect URLs**, with the slash at the end.
2. `.../auth/mfa`: check that TOTP is **Enabled**.
3. `.../settings/api-keys`: copy the **Publishable key**, which starts with `sb_publishable_`.

## Step 8: Start

Run one script in the repository root. It installs the packages, creates `deploy/.env` and generates the database passwords. It also turns on the git commit checks, so each commit needs Go and a running Docker (`git commit --no-verify` skips them).

```sh
./restart.sh          # Linux
./restart-macos.sh    # macOS
```

The first time, with Supabase not yet filled in, it stops and asks you to configure it. Open `deploy/.env`, remove the `#` from the last two lines and enter your values:

```sh
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Run the same script again.

On Windows use `.\restart-windows.ps1`. MongoDB and the API run in Docker, the site is a local development server, and the product data is imported the first time.

`./restart.sh stop` stops everything and keeps the data.

To go back to the local test sign-in, put the `#` back on those two lines and run the script again. See `deploy/README.md`.

## Step 9: Test

Open <http://localhost:4321/login/>.

1. Press the Google button. The page shows `Signed in as ...` and asks for no code. If you see "Google hasn't verified this app", press **Continue**.
2. Sign out and use email instead. The first time, you get a "Confirm your email address" message. Open its link in the same browser.
3. Scan the QR code and enter the 6 digits.
4. Open `/build/` and add a part. While you are signed in, it is saved to your account.
5. Press **View summary**, then **Place order**. The page shows `Order ORD-... placed.` with the total. This is a demonstration order: no payment is taken and nothing is shipped.

On `/login/`, **Clear synced builds** deletes the builds saved to your account. It does not delete orders, and copies in your browsers may remain.

## Step 10: Staff accounts (Staff Portal)

`/staff/` is only for `staff` or `admin` accounts. The two roles are not the same:

- `staff` can use the sample orders and stock.
- `admin` can do everything `staff` can. It can also see and cancel customer orders, and add, change and delete products (API only, with the 6-digit code).

Every signed-in account can save builds and place orders, with or without a role. An account has one role, and setting a role replaces the one before it. Running the `staff` query on an administrator takes customer orders away.

Have the account sign in on the site once, then set its role.

`https://supabase.com/dashboard/project/<ref>/sql/new`

1. Paste the query below and replace the quoted text with the account's email address. Separate several addresses with commas.
2. Press **Run**. The result must list every account with `role` set to `staff`.
3. On the site, sign out and sign in again so the role takes effect.

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"role":"staff"}'::jsonb
where email in ('first-address', 'second-address')
returning email, raw_app_meta_data->>'role' as role;
```

After sign-in the site goes to `/staff/`. Email accounts enter the 6-digit code first.

### Administrators

To make an administrator, run the same query with `admin`:

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb
where email in ('first-address')
returning email, raw_app_meta_data->>'role' as role;
```

Sign out and sign in again. A Google account needs no code. An email account enters the 6-digit code when it signs in, as before.

### Check that your sign-in carries the role

Sign in, press **F12**, open **Console**, paste the snippet below and press Enter. The browser may ask you to type `allow pasting` first. It reads only inside your browser. Do not send the whole token to anyone.

```js
const t = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /^sb-.*-auth-token$/.test(k))))?.access_token;
const c = t && JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
console.log(c ? { role: c.app_metadata.role, aal: c.aal, how: c.amr.map(x => x.method) } : 'not signed in');
```

| Result | Meaning |
| --- | --- |
| `role: 'staff'` and `how` includes `oauth` (Google) | You can open `/staff/` |
| `role: 'staff'` and `aal: 'aal2'` (email and code) | You can open `/staff/` |
| `role: 'staff'`, `aal: 'aal1'` and no `oauth` | Finish the 6-digit code first |
| `role: 'admin'` and `aal: 'aal2'` | You can open `/staff/`, including **Customer orders** |
| `role: 'admin'`, `aal: 'aal1'` and `how` includes `oauth` | You can open `/staff/`, including **Customer orders** |
| `role: 'admin'`, `aal: 'aal1'` and no `oauth` | Finish the 6-digit code first |
| `role: undefined` | Old sign-in. Sign out and sign in again |

### The two kinds of orders

- **Sample orders** and the stock are a few sample records in MongoDB. The API imports them from `backend/internal/staff/seed.json` the first time it starts. Your changes are saved. **Reset sample data** restores the samples.
- **Customer orders**, for administrators only, are the orders placed from `/build/`. An administrator can cancel a pending one. They do not change the stock, and **Reset sample data** does not touch them.

An account can place up to 50 orders. The list shows the newest 200.

### More SQL editor commands

Run these at `https://supabase.com/dashboard/project/<ref>/sql/new`. Replace `you@example.com` with the account's email address. Local and online share the accounts, so a change applies to both.

List every account with its role, last sign-in and whether the 6-digit code is set up:

```sql
select u.email,
       u.raw_app_meta_data->>'role' as role,
       u.last_sign_in_at,
       exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified') as has_code
from auth.users u
order by u.created_at;
```

Remove a role. Then sign out and sign in again:

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data - 'role'
where email = 'you@example.com'
returning email, raw_app_meta_data->>'role' as role;
```

Reset the 6-digit code, for example when the authenticator entry is lost. Make sure the request really comes from the account's owner. The next email sign-in shows a new QR code. The account, its role and its data stay:

```sql
delete from auth.mfa_factors
where user_id = (select id from auth.users where email = 'you@example.com')
returning friendly_name, status;
```

`No rows returned` means the email address is mistyped or the account has no code set up.

## Step 11: Send mail from your own address (Resend)

This step is optional. Without it, sign-in mail comes from Supabase's built-in sender (`mail.app.supabase.io`) and only a few messages can be sent. With it, [Resend](https://resend.com/) sends the mail.

The setting is stored on the Supabase project, not on your computer. Set it once and it applies to everyone who uses that project.

### Get an API key

| Option | Who can receive | How |
| --- | --- | --- |
| Send from the team domain | Anyone | Ask the teammate who set up Resend for a key that can only send. The domain's DNS records already exist |
| Try with your own Resend account | Only the address you registered with Resend | Create a key at <https://resend.com/api-keys> and use [Resend's testing address](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) as the sender |

**Paste the API key only into Supabase. Keep it out of the repository and do not send it to anyone.**

### Enter it in Supabase

`https://supabase.com/dashboard/project/<ref>/auth/smtp`

Turn on **Enable Custom SMTP**, fill in the table below and press **Save**.

| Field | Value |
| --- | --- |
| Sender email | `noreply@4realcomputer.com` (with your own account, Resend's testing address) |
| Sender name | `4RealComputer` |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | the API key |

### Test

Open <http://localhost:4321/login/>, sign in by email and check the sender of the newest message. Local testing needs only the `http://localhost:4321/login/` address from step 7. Leave Site URL as it is.

</details>

<details>
<summary>Remote: put it online</summary>

## Step 12: Put it online

This step is for the maintainer. The site stays on Cloudflare. The API and MongoDB run on a Linux server (Ubuntu, 2 GB RAM is enough), reached through a Cloudflare Tunnel at `https://api.4realcomputer.com`. The server needs no open web port.

Production uses the Supabase project from step 4, so accounts and roles are shared with local development.

### Server

Log in with `ssh root@<server-ip>` and install the tools:

```sh
apt-get update && apt-get install -y docker.io docker-compose-v2 docker-buildx git curl
curl -fsSL -o /tmp/cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
dpkg -i /tmp/cloudflared.deb
```

Create a key on the server and print its public half:

```sh
ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519
cat ~/.ssh/id_ed25519.pub
```

If the server already has a key, keep it and print its `.pub` file instead. In the GitHub repository, open **Settings**, **Deploy keys**, **Add deploy key**, paste the line and leave **Allow write access** unticked. The key to add is the server's, not the one you log in with.

Download the code and write the settings. The passwords are generated on the server:

```sh
git clone git@github.com:Comp3500-SoftwareEngineering/website.git /opt/website
cd /opt/website/deploy
umask 077
cat > .env <<END
MONGO_ROOT_PASSWORD=$(openssl rand -hex 24)
MONGO_APP_USER=comp3500app
MONGO_APP_PASSWORD=$(openssl rand -hex 24)
MONGO_DB=comp3500
SUPABASE_ISSUER=https://<ref>.supabase.co/auth/v1
ALLOWED_ORIGINS=https://store.4realcomputer.com
END
docker compose -f docker-compose.yml up -d --build --wait
curl http://127.0.0.1:8080/v1/products
```

Never copy `docker-compose.override.yml` to a server.

### Tunnel

1. In Cloudflare **Zero Trust**, open **Networks**, **Tunnels**, create a **Cloudflared** tunnel and choose Debian, 64-bit.
2. On the server, run the `cloudflared service install <token>` command the page shows. Keep the token private.
3. Add a **Published application** route: subdomain `api`, domain `4realcomputer.com`, no path, service URL `http://localhost:8080`. It is HTTP, not HTTPS. The DNS record is created for you, so do not add one by hand.
4. Open <https://api.4realcomputer.com/v1/products>. You should see the products.

### Sign-in addresses

`https://supabase.com/dashboard/project/<ref>/auth/url-configuration`

| Field | Value |
| --- | --- |
| Site URL | `https://store.4realcomputer.com` |
| Redirect URLs | add `https://store.4realcomputer.com/login/`, keep the `localhost` one |

Google lets only the test users sign in until the app is published.

1. At <https://console.cloud.google.com/auth/branding>, fill in the app name, support email and developer email, then:

   | Field | Value |
   | --- | --- |
   | Home page | `https://store.4realcomputer.com/` |
   | Privacy policy | `https://store.4realcomputer.com/privacy/` |
   | Terms of service | `https://store.4realcomputer.com/terms/` |
   | Authorized domain | `4realcomputer.com` |

   Leave the logo empty, because a logo needs a review by Google. Save.
2. At <https://console.cloud.google.com/auth/audience>, press **Publish app**. The button stays grey until step 1 is saved.

The Google redirect URI from step 5 does not change.

### Build variables

Do this after the API address works. In Cloudflare, open **Workers & Pages**, the `website` Worker, **Settings**, **Build**, **Variables and secrets** (the one under **Build**), and add these with the type **Variable**:

```
PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
PUBLIC_API_URL=https://api.4realcomputer.com
```

These values end up in the public site. Use the publishable key only, never the secret or `service_role` key. Saving does not rebuild, so retry the latest `main` build under **Deployments** and sign in at <https://store.4realcomputer.com/login/>. If the page looks unchanged, reload it with **Ctrl+Shift+R**.

For staff and administrator accounts, follow step 10 in the local section. For your own mail sender, follow step 11.

### Update the server

A merge to `main` deploys the site by itself. The server does not update itself:

```sh
ssh root@<server-ip> 'cd /opt/website && git pull --ff-only && docker compose -f deploy/docker-compose.yml up -d --build --wait'
```

Never run `docker compose down -v`: it deletes the database.

### Daily backup

On the server, create `/etc/cron.daily/mongo-backup` with this content and run `chmod 755` on it. It keeps 14 days in `/var/backups/mongo`.

```sh
#!/bin/sh
set -e
umask 077
mkdir -p /var/backups/mongo
cd /opt/website/deploy
out=/var/backups/mongo/$(date +%F).gz
docker compose -f docker-compose.yml exec -T mongo sh -c 'mongodump --quiet -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip' < /dev/null > "$out.tmp"
mv "$out.tmp" "$out"
find /var/backups/mongo -name '*.gz' -mtime +14 -delete
```

The backups are on the same disk as the database, so copy one to another computer from time to time.

</details>

## If something goes wrong

- `Error 400: redirect_uri_mismatch`: the redirect URI in step 5 is missing or mistyped. Fix it and wait a few minutes.
- Google says you have no access: the account is not in the test users from step 3.
- `Could not complete sign-in`: the link in the message was opened in another browser, or the `/login/` address from step 7 is missing.
- You are not sent to `/staff/` after signing in: usually an old sign-in. Sign out and sign in again. If the query returned `No rows returned`, the email address is mistyped.
- There is no **Place order** button: it appears on the build summary only when the site runs with the backend. The scripts in step 8 start both.
- There is no **Customer orders** tab: the sign-in does not carry the `admin` role. Run the query in step 10, then sign out and sign in again.
- No mail arrives: Supabase's built-in sender allows only a few messages, so wait an hour or do step 11. If step 11 is done and mail still does not arrive, check `.../logs/auth-logs` and <https://resend.com/emails>.
- The live login page says `Sign-in is unavailable on this site.`: the build variables in step 12 are missing, or the build was not retried after adding them.
- GitHub says `Key is already in use`: that key is already on an account or a repository. Use the server's own key.
- The site asks for a 6-digit code that you do not have: the account set it up earlier, possibly during local development. Sign in with Google, or reset the code with the query in step 10.
