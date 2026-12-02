# 設定教學：Google 與 email 登入（Supabase）

照順序做，約 40 分鐘（第 7 步另計 15 分鐘）。做完可以在 `http://localhost:4321` 用真的 Google 帳號和 email 登入。

只想在本機開發、不需要真的帳號，不用做這份。改用本機測試登入：見 [`deploy/README.md`](deploy/README.md)。

中文介面字樣可能和你畫面上的略有出入，括號是英文原名。

## 開始之前

需要：

- Google 帳號和 Supabase 帳號
- [Bun](https://bun.sh)、Docker（含 compose）
- authenticator app（email 登入要用）

**可以公開的值：** 專案代號 `<ref>`、Google 用戶端 ID、`sb_publishable_...`。

**不可以公開的值：** Google 用戶端密碼、Supabase 的 secret key 和 `service_role`、寄信用的 API token。不要放進這個倉庫，也不要貼給任何人。

## 第 1 步：Google 專案（3 分鐘）

<https://console.cloud.google.com/projectcreate>

1. 填名稱，按「建立」。
2. 開 <https://console.cloud.google.com/auth/overview>，確認上方選的是新專案。
3. 按「開始使用」(Get started)。
4. 填應用程式名稱和支援電子郵件。
5. 目標對象 (Audience) 選「外部」(External)。

不需要 Firebase。

## 第 2 步：Google 資料範圍（2 分鐘）

<https://console.cloud.google.com/auth/scopes>

1. 按「新增或移除範圍」。
2. **只勾這三個**：`.../auth/userinfo.email`、`.../auth/userinfo.profile`、`openid`。
3. 按「更新」。
4. 回到頁面按 **Save**。

多勾其他範圍會需要 Google 審查。

## 第 3 步：Google 測試使用者（2 分鐘）

<https://console.cloud.google.com/auth/audience>

1. 找「測試使用者」(Test users)。
2. 按「Add users」。
3. 填要用來登入的 Google 帳號，儲存。

沒加入的帳號登不進去。

## 第 4 步：建 Supabase 專案（8 分鐘）

<https://supabase.com/dashboard> → **New project**

1. **Project name**：例如 `4realcomputer-dev`。開發和正式分開建。
2. **Database password**：按 Generate a password，存進密碼管理器。網站用不到它。
3. **Region**：Southeast Asia (Singapore)。建立後不能改。
4. **Data access**：取消 Enable Data API，勾選 Enable RLS on new tables automatically。
5. 按 **Create new project**。

我們只用 Supabase 做登入，資料在 MongoDB。「supabase-js 需要 Data API」的警告可以忽略。

等狀態變 **Healthy**（最多約 5 分鐘）。PostgREST 顯示 Disabled 是正常的。

瀏覽器網址 `supabase.com/dashboard/project/<ref>` 裡的 `<ref>` 就是專案代號。下面的網址把 `<ref>` 換成你的。

## 第 5 步：Google OAuth 用戶端（5 分鐘）

<https://console.cloud.google.com/auth/clients/create>

1. 應用程式類型選「網頁應用程式」(Web application)。
2. 「已授權的 JavaScript 來源」填 `http://localhost:4321`。
3. 「已授權的**重新導向 URI**」填下面這行，一字不差，結尾沒有斜線。
4. 按「建立」。
5. 複製用戶端 ID 和用戶端密碼。

```
https://<ref>.supabase.co/auth/v1/callback
```

## 第 6 步：Supabase 設定（10 分鐘）

### 6.1 開啟 Google

`https://supabase.com/dashboard/project/<ref>/auth/providers` → **Google**

1. 打開 Enable Sign in with Google。
2. 貼用戶端 ID 和用戶端密碼。
3. Skip nonce checks 和 Allow users without an email 保持關閉。
4. 按 **Save**。

### 6.2 其他登入方式

同一頁。

- 保留 Email 和 Google。
- **不要開其他 OAuth provider**。所有 `oauth` 登入都會跳過 2FA。
- anonymous sign-ins 保持關閉。

### 6.3 回跳網址

`https://supabase.com/dashboard/project/<ref>/auth/url-configuration`

Redirect URLs 加下面這行。結尾斜線要有，不用萬用字元。

```
http://localhost:4321/login/
```

### 6.4 兩步驟驗證

`https://supabase.com/dashboard/project/<ref>/auth/mfa`

確認 TOTP 是 **Enabled**。

### 6.5 簽章金鑰

打開 `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`。

- 看到 `"alg":"ES256"` 或 `RS256`：可以了。新專案通常已經是。
- 清單是空的：到 `.../settings/jwt` 建一把並切換過去，否則 API 無法驗證 token。

### 6.6 拿 Publishable key

`https://supabase.com/dashboard/project/<ref>/settings/api-keys`

複製 `sb_publishable_` 開頭那串。

## 第 7 步：用自己的網域寄信（15 分鐘，可以先跳過）

不設定的話，信由 Supabase 內建寄出，寄件人是 Supabase 的地址，每小時只能寄很少幾封。設定後登入仍由 Supabase 處理，只是信改用你的網域寄。

下面用 Cloudflare Email Service。注意兩件事：

- SMTP 功能還在 **beta**。
- **寄給任何人需要 Workers Paid 方案**（含每月 3,000 封）。免費方案只能寄給帳號裡驗證過的收件地址。

### 7.1 開通寄信網域

Cloudflare Dashboard → Compute → Email Service → **Email Sending**

1. 按 **Onboard Domain**。
2. 選你的網域。
3. 檢查它要加的 DNS 記錄。
4. 按 **Done**。
5. 等 5 到 15 分鐘生效。

網域本來沒有 DMARC 記錄的話，Cloudflare 會加一條 `p=reject`。同一個網域還有別的寄信服務時，先確認那些服務有通過 SPF 或 DKIM，否則它們的信會被拒收。

### 7.2 建 API token

[建立 token 的官方說明](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)

1. 權限只給 **Email Sending: Edit**。
2. 建立後複製。只會顯示一次。

### 7.3 填進 Supabase

`https://supabase.com/dashboard/project/<ref>/auth/smtp`

1. 打開自訂 SMTP。
2. Sender email 填你網域的地址，寫成 `noreply` 加上 `@` 和你的網域。Sender name 填店名。
3. Host `smtp.mx.cloudflare.net`，Port `465`。
4. Username 就是文字 `api_token`。Password 貼剛才的 token。
5. 按 Save。

自訂 SMTP 開啟後預設每小時 30 封，可在 `.../auth/rate-limits` 調整。

### 不想付費：改用 Resend

流程一樣：在 [Resend](https://resend.com) 驗證網域，把它給的 DNS 記錄加到 Cloudflare。SMTP 填 Host `smtp.resend.com`、Port `465`、Username `resend`、Password 用 Resend API key。免費方案有每日上限，以官網為準。

## 第 8 步：在本機跑起來（5 分鐘）

在倉庫根目錄。第一次先裝套件、建 `deploy/.env`：

```sh
bun install
cp deploy/.env.example deploy/.env    # 兩個密碼用 openssl rand -hex 24 產生
```

換成你的兩個值：

```sh
export SUPABASE_URL=https://<ref>.supabase.co
export SUPABASE_KEY=sb_publishable_...
```

啟動 MongoDB 和 API（不啟動本機測試登入）：

```sh
(cd deploy && SUPABASE_ISSUER=$SUPABASE_URL/auth/v1 ALLOWED_ORIGINS=http://localhost:4321 \
  docker compose -f docker-compose.yml up -d --build api)
```

啟動網站：

```sh
bun run astro dev stop
PUBLIC_API_URL=http://localhost:8080 PUBLIC_SUPABASE_URL=$SUPABASE_URL \
  PUBLIC_SUPABASE_PUBLISHABLE_KEY=$SUPABASE_KEY bun run astro dev --background
```

停止：

```sh
bun run astro dev stop
(cd deploy && docker compose -f docker-compose.yml down)
```

`./restart.sh` 啟動的是本機測試登入，會蓋掉上面的設定。

## 第 9 步：測試（5 分鐘）

開 <http://localhost:4321/login/>。

1. 按 Google。應該顯示 `Signed in as ...`，**不要求**驗證碼。出現「Google hasn't verified this app」按 Continue。
2. 登出，改用 email。第一次收到的是「Confirm your email address」信。
3. **在同一個瀏覽器**開信裡的連結。
4. 應該要求掃 QR code 並輸入 6 位數。沒要求就是有問題。
5. 開 `/build/` 加一個零件，在另一個瀏覽器登入同一帳號，應該看到同一份。

## 卡住了

**`Error 400: redirect_uri_mismatch`**
第 5 步的重新導向 URI 沒填或打錯。改完等幾分鐘。

**Google 說無權存取 (access blocked)**
帳號沒加到第 3 步的測試使用者。

**點信裡連結後 `Could not complete sign-in`**
用了別的瀏覽器開連結，或第 6.3 步沒加 `/login/` 網址。

**收不到信**
Supabase 內建寄信有次數和收件人限制。做第 7 步。

**`Sign-in is unavailable on this site.`**
啟動網站時沒帶第 8 步的 `PUBLIC_SUPABASE_*`。

## 管理員

把該使用者的 `app_metadata.role` 設為 `admin`（Dashboard，或 SQL 改 `auth.users.raw_app_meta_data`）。不要用 `user_metadata`。管理員必須有已驗證的 TOTP，用 Google 登入也一樣。

## 正式環境

另建一個 Supabase 專案，上面步驟重做，網址換成正式的：

- JavaScript 來源 `https://store.4realcomputer.com`
- Redirect URL `https://store.4realcomputer.com/login/`
- 網站建置時帶 `PUBLIC_SUPABASE_URL`、`PUBLIC_SUPABASE_PUBLISHABLE_KEY`、`PUBLIC_API_URL`
- API 的 `deploy/.env` 加 `SUPABASE_ISSUER=https://<ref>.supabase.co/auth/v1` 和 `ALLOWED_ORIGINS=https://store.4realcomputer.com`，用 `docker compose -f docker-compose.yml up -d`
- Google 的應用程式要發布 (Publish app)，否則只有測試使用者能登入

後端的正式部署不在這份教學裡。

## 參考

- [Supabase：Login with Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
- [Supabase：自訂 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- [Cloudflare Email Service：SMTP](https://developers.cloudflare.com/email-service/api/send-emails/smtp/)
- [Cloudflare Email Service：價格](https://developers.cloudflare.com/email-service/platform/pricing/)
- [`backend/API.md`](backend/API.md)
- [`deploy/README.md`](deploy/README.md)
