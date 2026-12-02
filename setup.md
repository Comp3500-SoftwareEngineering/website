# 設定教學：Google 登入與 Supabase

中文介面字樣可能和你畫面上的略有出入，括號是英文原名。

**不要把用戶端密碼（Client Secret）、`service_role` key 放進這個倉庫或貼給任何人。**

## 進度

- [x] 建立 Google Cloud 專案
- [x] 資料存取權：加入三個範圍
- [ ] 目標對象：加測試使用者
- [ ] 建立 Supabase 專案，複製 Callback URL
- [ ] 建立 OAuth 用戶端
- [ ] Supabase 設定
- [ ] 網站與 API 的環境變數
- [ ] 用真實帳號測試登入

## 1. Google Cloud 專案

1. 開 <https://console.cloud.google.com/projectcreate>。
2. 填專案名稱，按「建立」。
3. 開 <https://console.cloud.google.com/auth/overview>，確認上方選的是新專案，按「開始使用」(Get started)。
4. 填「應用程式名稱」和「使用者支援電子郵件」，「目標對象」(Audience) 選「外部」(External)。

這個網站不需要 Firebase。

## 2. 資料存取權（Data Access）

按「新增或移除範圍」，**只勾這三個**：

- `.../auth/userinfo.email`
- `.../auth/userinfo.profile`
- `openid`

按「更新」，回到頁面按 **Save**。三個都應該出現在「非機密範圍」。多勾其他範圍會需要 Google 審查。

## 3. 測試使用者

左側「目標對象」→「測試使用者」(Test users)，加入要用來測試的 Google 帳號。

## 4. Supabase 專案與 Callback URL

1. 開 <https://supabase.com/dashboard>，按建立專案（開發用，正式環境另開一個）：

| 欄位 | 設定 |
| --- | --- |
| Project name | `4realcomputer-dev` |
| Database password | 用 Generate a password，存進密碼管理器。網站用不到它 |
| Region | Southeast Asia (Singapore)。建立後不能改 |
| Enable Data API | 取消。我們只用 Supabase 做登入，資料在 MongoDB |
| Enable RLS on new tables automatically | 勾選 |

   畫面上「supabase-js 需要 Data API 才能查詢資料庫」的警告可以忽略，網站不查詢 Supabase 的資料庫。

2. Authentication → Sign In / Providers → Google，複製 **Callback URL**。

## 5. OAuth 用戶端

1. Google Auth Platform 左側「用戶端」(Clients) →「建立用戶端」。
2. 類型選「網頁應用程式」(Web application)。
3. 「已授權的 JavaScript 來源」加：
   - `http://localhost:4321`
   - `https://store.4realcomputer.com`
4. 「已授權的重新導向 URI」貼上 Supabase 的 Callback URL。
5. 按「建立」，記下用戶端 ID 和用戶端密碼。

## 6. Supabase 設定

1. Sign In / Providers → Google：貼上用戶端 ID 和密碼，啟用。
2. Sign In / Providers：保留 Email（magic link）和 Google，關閉 anonymous sign-ins。**不要啟用其他 OAuth provider**，因為所有 `oauth` 登入都會跳過 2FA。
3. URL Configuration 的 redirect 清單加（完整網址，不用萬用字元）：
   - `http://localhost:4321/login/`
   - `https://store.4realcomputer.com/login/`
4. Multi-Factor：啟用 TOTP 的 enroll 和 verify。
5. JWT Signing Keys：建立非對稱金鑰（ES256 或 RS256）並切換過去。打開 `<專案網址>/auth/v1/.well-known/jwks.json`，清單不能是空的，否則 API 無法驗證 token。
6. 正式寄信需要設定自訂 SMTP。

### 管理員

把該使用者的 `app_metadata.role` 設為 `admin`（Dashboard，或 SQL 改 `auth.users.raw_app_meta_data`）。不要用 `user_metadata`。管理員必須有已驗證的 TOTP，用 Google 登入也一樣。

## 7. 環境變數

網站（建置時）：

```sh
PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
PUBLIC_API_URL=https://<你的 API 網址>
```

API（`deploy/.env`，已被 gitignore）：

```sh
SUPABASE_ISSUER=https://<ref>.supabase.co/auth/v1
ALLOWED_ORIGINS=https://store.4realcomputer.com
```

正式環境用 `docker compose -f docker-compose.yml up -d`，不包含本機的 dev issuer。

## 8. 測試

1. 用 Google 登入：不應該要求驗證碼。
2. 用 email 連結登入：應該要求註冊 authenticator 並輸入 6 位數。
3. 在兩個瀏覽器登入同一帳號，`/build/` 的建置應該一樣。
4. 解碼一個真實 token，確認 `amr` 的值：Google 應為 `oauth`，email 連結預期為 `otp`（**尚未用真實 Supabase 驗證**）。

## 參考

- [Supabase：Login with Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
- [`backend/API.md`](backend/API.md)
- [`deploy/README.md`](deploy/README.md)
