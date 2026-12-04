---
layout: ../../layouts/GuideLayout.astro
---

# Set up Google and email sign-in

Follow the steps in order. At the end you can sign in at `http://localhost:4321` with a Google account or by email.

You need a Google account, a Supabase account, [Docker](https://docs.docker.com/get-docker/) with compose, [Bun](https://bun.sh) and an authenticator app.

**Never put the Google client secret or the Supabase secret key in the repository, and never send them to anyone.**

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

### Live site address

`.../auth/url-configuration`

| Field | Value |
| --- | --- |
| Site URL | `https://4realcomputer.com` |
| Redirect URLs | add `https://4realcomputer.com/login/` |

`4realcomputer.com` will not open until it is attached to the site. The site is currently at `https://store.4realcomputer.com`.

## If something goes wrong

- `Error 400: redirect_uri_mismatch`: the redirect URI in step 5 is missing or mistyped. Fix it and wait a few minutes.
- Google says you have no access: the account is not in the test users from step 3.
- `Could not complete sign-in`: the link in the message was opened in another browser, or the `/login/` address from step 7 is missing.
- You are not sent to `/staff/` after signing in: usually an old sign-in. Sign out and sign in again. If the query returned `No rows returned`, the email address is mistyped.
- There is no **Place order** button: it appears on the build summary only when the site runs with the backend. The scripts in step 8 start both.
- There is no **Customer orders** tab: the sign-in does not carry the `admin` role. Run the query in step 10, then sign out and sign in again.
- No mail arrives: Supabase's built-in sender allows only a few messages, so wait an hour or do step 11. If step 11 is done and mail still does not arrive, check `.../logs/auth-logs` and <https://resend.com/emails>.
