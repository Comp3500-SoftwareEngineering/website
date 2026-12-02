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

第一次先做：

```sh
bun install
cp deploy/.env.example deploy/.env
```

打開 `deploy/.env`：

1. 兩個密碼用 `openssl rand -hex 24` 產生的字串。
2. 把最後兩行的 `#` 拿掉，填你的值：

```sh
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

然後在倉庫根目錄跑：

```sh
./restart.sh          # Linux
./restart-macos.sh    # macOS
```

Windows 用 `.\restart-windows.ps1`。MongoDB 和 API 跑在 Docker，網站是本機的開發伺服器，商品資料第一次會自動匯入。

停止：`./restart.sh stop`（資料保留）。

把那兩行改回 `#` 開頭，再跑一次，就回到本機測試登入（見 [`deploy/README.md`](deploy/README.md)）。

## 第 9 步：測試

開 <http://localhost:4321/login/>。

1. 按 Google。顯示 `Signed in as ...`，不要求驗證碼。看到「Google hasn't verified this app」按 Continue。
2. 登出，改用 email。第一次收到「Confirm your email address」信，**在同一個瀏覽器**開連結。
3. 接著要求掃 QR code 並輸入 6 位數。
4. 開 `/build/` 加一個零件，登入狀態下會存到你的帳號。

## 卡住了

- **`Error 400: redirect_uri_mismatch`**：第 5 步的重新導向 URI 沒填或打錯。改完等幾分鐘。
- **Google 說無權存取**：帳號沒加到第 3 步的測試使用者。
- **`Could not complete sign-in`**：用了別的瀏覽器開信裡的連結，或第 7 步沒加 `/login/` 網址。
- **收不到信**：Supabase 內建寄信次數很少，等一小時再試。
