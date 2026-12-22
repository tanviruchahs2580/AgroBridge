# Personal-data map — Bangladesh PDPO 2025 (agent-prepared inventory)

Status: **data inventory for counsel review, not legal advice and not a
compliance claim.** Prepared 2026-12-22 from the production schema
(`apps/api/prisma/postgres/schema.prisma`), the retention policy
(`apps/api/src/shared/retention.ts`), and the deployment runbook
(`docs/runbooks/live-deployment.md`). Counsel maps the Personal Data
Protection Ordinance 2025 obligations (consent, data-subject rights,
sensitive-data handling, cross-border transfer, breach notification,
processor contracts) onto this map; policy/in-app text changes follow
owner approval (`PRIVACY_POLICY.md` §6 currently states US East hosting).

## Where data lives

| Store | Contents | Location today |
|---|---|---|
| Neon PostgreSQL (production DB) | Every table below | United States (US East) per `PRIVACY_POLICY.md` §6 and the live-deployment runbook; region not pinned in repo config |
| Vercel Functions (`iad1`) | Request-scoped processing only; structured logs via pino (redacted identifiers — see `shared/logging/logger.ts`) | US East |
| Object bytes in PostgreSQL | `StoredObject.data` (disease photos, metadata-stripped) | Same Neon database (object-storage migration is a separate planned package) |
| Client devices | Web: tokens in memory only, session cookie; Android: same bundle in WebView | User devices in Bangladesh |

## Personal-data inventory by category

| Category | Fields (table) | Purpose | Sensitivity notes |
|---|---|---|---|
| Identity & contact | `User.phone` (unique, normalized), `email`, `fullName`, `langPref`, `region` | Account identity, login, OTP delivery | Phone is the primary identifier; never logged in plaintext (masked/`phoneMasked` only) |
| Credentials | `User.passwordHash` (bcrypt/Argon2id), `totpSecret` (AES-256-GCM sealed when `TOTP_ENCRYPTION_KEY` is set), `RefreshToken.tokenHash` | Authentication | Hashes only; TOTP secrets sealed at rest when configured |
| Farmer profile | `FarmerProfile.nidLast4`, `address`, `district`, `upazila`, `membershipTier` | Advisory localisation, membership | `nidLast4` is a partial national-ID fragment — treat as sensitive |
| Farm geography | `Farm.lat/lng/address/district/upazila`, `Plot` details, `CropCycle` | Weather localisation, farm records | Precise coordinates are sensitive location data |
| Health-of-crop imagery | `DiseaseCase` + `StoredObject.data` bytes, `cropGuess` | Agronomist review queue (`PENDING_REVIEW`) | Image metadata (EXIF/GPS) stripped at intake; bytes stored in DB |
| Advisory content | `AdvisoryQuery.question/answer`, `AiUsageLog` | AI advisory history and cost accounting | Free-text questions may contain user-entered PII; hosted-LLM path is off by default (offline engine) |
| Commerce | `Order.shippingName/shippingPhone/shippingAddress`, `Cart`, `Booking`, `ProcurementOrder` | Marketplace, services, procurement | Shipping phone/address are third-party PII the buyer supplies |
| Money | `Wallet`, `WalletTransaction`, `Payment`, `Withdrawal.destination` | Balances, payouts | Financial data; sandbox payments only until the live-payments gate |
| Security telemetry | `AuditLog` (actor, ip, meta), `LoginAttempt.phoneKey` (salted hash), `OtpChallenge.phone/codeHash`, `AnalyticsEvent` | Abuse prevention, incident trail | IP addresses and phone hashes retained per windows below |
| Communications | `Notification`, OTP challenges | Step-up and verification flows | SMS bodies are codes, never logged |

## Retention (automated, `shared/retention.ts`)

- Refresh tokens (expired/revoked): **30 days**
- Audit log, analytics events, notifications, AI usage logs, advisory
  queries: **180 days** (money-path audit actions kept longer by design)
- Pending upload purges: **30 days** (after a final purge attempt)

Account deletion (`DELETE /auth/me`) removes the account's live data;
audit rows for money-path actions survive inside the 180-day window as
the security trail of record.

## Data-subject rights flows that exist today

- **Access/export:** `GET /auth/me/export` — walks every table for the
  authenticated user (`dataExport.ts`), rate-limited.
- **Rectification:** `PATCH /auth/me` profile update.
- **Erasure:** `DELETE /auth/me` (step-up verified; blocked while
  in-flight orders exist).
- **Consent capture:** registration requires explicit consent
  (`consent: true`) recorded as an immutable `CONSENT_CAPTURED` audit
  event with policy version (`POLICY_VERSION` in the auth module).

## Processors

| Processor | Role | Data received |
|---|---|---|
| Vercel | Hosting (web + API functions) | All request data in transit; logs (redacted) |
| Neon (via Vercel Marketplace) | PostgreSQL database | All tables above |
| SSLCommerz | Payments | Order/payment references — **sandbox only**; live adapter not activated |
| SMS provider (HTTP adapter) | OTP delivery | Phone number + code — **not activated** (sandbox/none in production today) |
| OpenAI-compatible endpoint (optional) | Hosted AI adapter | Advisory questions — **off by default** (`AI_PROVIDER=offline`); budget-guarded when enabled |

## Open items for counsel / owner

- PDPO 2025 mapping sign-off (this map is the input, not the conclusion).
- Cross-border transfer basis for US-East hosting; region decision is a
  separate owner decision (master plan D-17).
- Breach-notification procedure and timelines (no runbook yet).
- Processor contracts/DPA status for each vendor above.
- Google Play data-safety answers re-check against this inventory.
