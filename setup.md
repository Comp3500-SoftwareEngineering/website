# 設定教學：Google 與 email 登入（Supabase）

照順序做，約 30 分鐘。做完可以在 `http://localhost:4321` 用真的 Google 帳號和 email 登入。

只想在本機開發、不需要真的帳號，不用做這份。改用本機測試登入：見 [`deploy/README.md`](deploy/README.md)。

中文介面字樣可能和你畫面上的略有出入，括號是英文原名。

## 需要先有

- Google 帳號和 Supabase 帳號
- [Bun](https://bun.sh)、Docker（含 compose）
- authenticator app（email 登入要用）

## 會拿到的值

| 值 | 範例 | 能公開嗎 | 填在哪 |
| --- | --- | --- | --- |
| 專案代號 `<ref>` | `abcdefghijklmnopqrst` | 可以 | 下面所有網址 |
| Google 用戶端 ID | `....apps.googleusercontent.com` | 可以 | Supabase |
| Google 用戶端密碼 | `GOCSPX-...` | **不可以** | 只填 Supabase |
| Publishable key | `sb_publishable_...` | 可以 | 網站環境變數 |
| Secret key、`service_role` | `sb_secret_...` | **不可以** | 哪裡都不用填 |

**不可以公開的值，不要放進這個倉庫，也不要貼給任何人。**

## 1. Google 專案

1. <https://console.cloud.google.com/projectcreate>：填名稱，按「建立」。
2. <https://console.cloud.google.com/auth/overview>：確認上方選的是新專案，按「開始使用」(Get started)。
3. 填應用程式名稱和支援電子郵件，目標對象 (Audience) 選「外部」(External)。

不需要 Firebase。

## 2. Google 資料範圍

<https://console.cloud.google.com/auth/scopes>

按「新增或移除範圍」，**只勾這三個**：

- `.../auth/userinfo.email`
- `.../auth/userinfo.profile`
- `openid`

按「更新」，回到頁面按 **Save**。多勾其他範圍會需要 Google 審查。

## 3. Google 測試使用者

<https://console.cloud.google.com/auth/audience> →「測試使用者」(Test users) → 加入要用來登入的 Google 帳號。沒加入的帳號登不進去。

## 4. 建 Supabase 專案

<https://supabase.com/dashboard> → New project。

| 欄位 | 設定 |
| --- | --- |
| Project name | 例如 `4realcomputer-dev`（開發和正式分開建） |
| Database password | 按 Generate a password，存進密碼管理器。網站用不到 |
| Region | Southeast Asia (Singapore)。建立後不能改 |
| Enable Data API | **取消**。只用 Supabase 做登入，資料在 MongoDB |
| Enable RLS on new tables automatically | 勾選 |

「supabase-js 需要 Data API」的警告可以忽略。

建立後等狀態變 **Healthy**（最多約 5 分鐘）。PostgREST 顯示 Disabled 是正常的。

瀏覽器網址 `supabase.com/dashboard/project/<ref>` 裡的 `<ref>` 就是專案代號。下面的網址把 `<ref>` 換成你的。

## 5. Google OAuth 用戶端

<https://console.cloud.google.com/auth/clients/create>

| 欄位 | 填什麼 |
| --- | --- |
| 應用程式類型 | 網頁應用程式 (Web application) |
| 已授權的 JavaScript 來源 | `http://localhost:4321` |
| 已授權的**重新導向 URI** | `https://<ref>.supabase.co/auth/v1/callback` |

重新導向 URI 要一字不差，結尾沒有斜線。按「建立」後複製用戶端 ID 和密碼。

## 6. Supabase 設定

| 網址 | 做什麼 |
| --- | --- |
| `https://supabase.com/dashboard/project/<ref>/auth/providers` → Google | 打開 Enable Sign in with Google，貼用戶端 ID 和密碼，**Save**。Skip nonce checks 和 Allow users without an email 保持關閉 |
| 同一頁 | 保留 Email 和 Google。**不要開其他 OAuth provider**（所有 `oauth` 登入都會跳過 2FA），anonymous sign-ins 保持關閉 |
| `.../auth/url-configuration` | Redirect URLs 加 `http://localhost:4321/login/`，結尾斜線要有，不用萬用字元 |
| `.../auth/mfa` | TOTP 顯示 Enabled |
| `.../settings/api-keys` | 複製 **Publishable key** |

JWT 簽章金鑰要是非對稱的（新專案通常已經是）。打開 `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`，看到 `"alg":"ES256"`（或 `RS256`）就可以。清單是空的話，到 `.../settings/jwt` 建一把並切換過去，否則 API 無法驗證 token。

## 7. 在本機跑起來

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

## 8. 測試

1. 開 <http://localhost:4321/login/>，按 Google。應該顯示 `Signed in as ...`，**不要求**驗證碼。出現「Google hasn't verified this app」按 Continue。
2. 登出，改用 email。第一次收到的是「Confirm your email address」信，**在同一個瀏覽器**開裡面的連結。
3. email 登入接著要求掃 QR code 並輸入 6 位數。沒要求就是有問題。
4. 開 `/build/` 加一個零件，在另一個瀏覽器登入同一帳號，應該看到同一份。

## 卡住了

| 看到什麼 | 原因和做法 |
| --- | --- |
| `Error 400: redirect_uri_mismatch` | 第 5 步的重新導向 URI 沒填或打錯。改完等幾分鐘 |
| Google 說無權存取 (access blocked) | 帳號沒加到第 3 步的測試使用者 |
| 點信裡連結後 `Could not complete sign-in` | 用了別的瀏覽器開連結，或 `.../auth/url-configuration` 沒加 `/login/` 網址 |
| 收不到信 | Supabase 內建寄信有次數和收件人限制。給其他人用要設[自訂 SMTP](https://supabase.com/docs/guides/auth/auth-smtp) |
| `Sign-in is unavailable on this site.` | 啟動網站時沒帶第 7 步的 `PUBLIC_SUPABASE_*` |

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
- [`backend/API.md`](backend/API.md)
- [`deploy/README.md`](deploy/README.md)
