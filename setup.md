# 設定教學：Google 與 email 登入

照順序做，做完可以在 `http://localhost:4321` 用 Google 帳號和 email 登入。

需要：Google 帳號、Supabase 帳號、[Docker](https://docs.docker.com/get-docker/)（含 compose）、[Bun](https://bun.sh)、authenticator app。

**Google 用戶端密碼和 Supabase 的 secret key 不要放進倉庫，也不要貼給任何人。**

## 第 1 步：Google 專案

<https://console.cloud.google.com/projectcreate>

1. 填名稱，按「建立」。
2. 開 <https://console.cloud.google.com/auth/overview>，確認上方選的是新專案，按「開始使用」(Get started)。
3. 填應用程式名稱和支援電子郵件，目標對象選「外部」(External)。

## 第 2 步：Google 資料範圍

<https://console.cloud.google.com/auth/scopes>

1. 按「新增或移除範圍」。
2. **只勾這三個**：`.../auth/userinfo.email`、`.../auth/userinfo.profile`、`openid`。
3. 按「更新」，回到頁面按 **Save**。

## 第 3 步：Google 測試使用者

<https://console.cloud.google.com/auth/audience>

「測試使用者」→「Add users」→ 填要用來登入的 Google 帳號 → 儲存。

## 第 4 步：Supabase 專案

<https://supabase.com/dashboard> → **New project**

1. **Project name**：例如 `4realcomputer-dev`。
2. **Database password**：按 Generate a password，存進密碼管理器。
3. **Region**：Southeast Asia (Singapore)。
4. **取消** Enable Data API，**勾選** Enable RLS on new tables automatically。
5. 按 **Create new project**，等狀態變 **Healthy**（約 5 分鐘）。

網址 `supabase.com/dashboard/project/<ref>` 裡的 `<ref>` 就是專案代號，下面都換成你的。

## 第 5 步：Google OAuth 用戶端

<https://console.cloud.google.com/auth/clients/create>

1. 應用程式類型選「網頁應用程式」。
2. 「已授權的 JavaScript 來源」填 `http://localhost:4321`。
3. 「已授權的**重新導向 URI**」填下面這行，結尾沒有斜線。
4. 按「建立」，複製用戶端 ID 和用戶端密碼。

```
https://<ref>.supabase.co/auth/v1/callback
```

## 第 6 步：貼回 Supabase

`https://supabase.com/dashboard/project/<ref>/auth/providers` → **Google**

1. 打開 Enable Sign in with Google。
2. 貼用戶端 ID 到 Client IDs，密碼到 Client Secret。
3. 其他兩個開關保持關閉，按 **Save**。

同一頁只保留 Email 和 Google，**不要開其他 OAuth provider**（它們會跳過兩步驟驗證）。

## 第 7 步：Supabase 其他設定

1. `.../auth/url-configuration`：Redirect URLs 加 `http://localhost:4321/login/`（結尾要有斜線）。
2. `.../auth/mfa`：確認 TOTP 是 **Enabled**。
3. `.../settings/api-keys`：複製 **Publishable key**（`sb_publishable_` 開頭）。

## 第 8 步：啟動

在倉庫根目錄跑一次。它會自己裝套件、建 `deploy/.env`、產生資料庫密碼：

```sh
./restart.sh          # Linux
./restart-macos.sh    # macOS
```

第一次且還沒填 Supabase 時，它會停下來要求設定。打開 `deploy/.env`，把最後兩行的 `#` 拿掉，填你的值：

```sh
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

再跑一次同一個指令。

Windows 用 `.\restart-windows.ps1`。MongoDB 和 API 跑在 Docker，網站是本機的開發伺服器，商品資料第一次會自動匯入。

停止：`./restart.sh stop`（資料保留）。

把那兩行改回 `#` 開頭，再跑一次，就回到本機測試登入（見 [`deploy/README.md`](deploy/README.md)）。

## 第 9 步：測試

開 <http://localhost:4321/login/>。

1. 按 Google。顯示 `Signed in as ...`，不要求驗證碼。看到「Google hasn't verified this app」按 Continue。
2. 登出，改用 email。第一次收到「Confirm your email address」信，**在同一個瀏覽器**開連結。
3. 接著要求掃 QR code 並輸入 6 位數。
4. 開 `/build/` 加一個零件，登入狀態下會存到你的帳號。

## 第 10 步：員工帳號（Staff Portal）

`/staff/` 只給 `staff` 或 `admin` 帳號。先讓那個帳號在網站登入過一次，再設角色。

`https://supabase.com/dashboard/project/<ref>/sql/new`

1. 貼下面這段，把引號裡換成帳號的 email（一個以上用逗號分開）。
2. 按 **Run**。結果要列出每個帳號，`role` 是 `staff`。
3. 回網站 **Sign out 再登入一次**，角色才生效。

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"role":"staff"}'::jsonb
where email in ('第一個地址', '第二個地址')
returning email, raw_app_meta_data->>'role' as role;
```

登入完成後會自動到 `/staff/`。email 帳號要先輸入 6 位數。

### 檢查登入有沒有帶到角色

登入後按 **F12** → **Console**，貼下面這段按 Enter（瀏覽器可能要先輸入 `allow pasting`）。它只在你的瀏覽器裡讀，**不要把整個 token 貼給別人**。

```js
const t = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /^sb-.*-auth-token$/.test(k))))?.access_token;
const c = t && JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
console.log(c ? { role: c.app_metadata.role, aal: c.aal, how: c.amr.map(x => x.method) } : '沒有登入');
```

- `role: 'staff'`，`how` 有 `oauth`（Google）：可以進 `/staff/`。
- `role: 'staff'`，`aal: 'aal2'`（email 加驗證碼）：可以進。
- `role: 'staff'`，`aal: 'aal1'`，沒有 `oauth`：驗證碼還沒完成。
- `role: undefined`：舊的登入。**Sign out 再登入**。

Staff Portal 的訂單和庫存是幾筆範例資料，存在 MongoDB，API 第一次啟動時自動從 `backend/internal/staff/seed.json` 匯入。操作會存起來；按「Reset sample data」還原成範例。

## 卡住了

- **`Error 400: redirect_uri_mismatch`**：第 5 步的重新導向 URI 沒填或打錯。改完等幾分鐘。
- **Google 說無權存取**：帳號沒加到第 3 步的測試使用者。
- **`Could not complete sign-in`**：用了別的瀏覽器開信裡的連結，或第 7 步沒加 `/login/` 網址。
- **登入後沒到 `/staff/`**：多半是舊的登入。Sign out 再登入。SQL 回 `No rows returned` 代表 email 打錯。
- **收不到信**：Supabase 內建寄信次數很少，等一小時再試。



# Custom SMTP for Supabase Auth (noreply@4realcomputer.com)

## 1. Choose SMTP provider
We use Resend as the email delivery service.
Sign up: https://resend.com/

## 2. Verify domain in Resend
1. Add domain: `4realcomputer.com`
2. Resend will provide DNS records (TXT / CNAME / MX)
3. Go to Cloudflare → DNS → Records
   - Add all Resend DNS records
   - Keep the existing records. Resend's MX goes on the `send` subdomain, not on `4realcomputer.com` itself
4. Return to Resend and verify the domain
5. Copy the Resend API Key (this will be the SMTP password)

## 3. Configure Custom SMTP in Supabase
Project Settings → Auth → SMTP Settings
- Enable Custom SMTP
- Host: `smtp.resend.com`
- Port: `465`
- Username: `resend`
- Password: Resend API Key
- Sender email: `noreply@4realcomputer.com`
- Sender name: `4RealComputer`
- Save

## 4. Update Auth URLs
Authentication → URL Configuration
- Site URL: `https://store.4realcomputer.com`
- Redirect URLs: add `https://store.4realcomputer.com/login/` (keep `http://localhost:4321/login/` for local testing)

## 5. Notes
- This only affects Supabase Auth built-in emails (verification, password reset, invitation).
- If our Go backend needs to send separate notification emails, reuse the same Resend API / SMTP credentials.
- DNS propagation may take several minutes.
