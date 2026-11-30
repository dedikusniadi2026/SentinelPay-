# SentinelPay — Laporan Akhir Kematangan Rekayasa

Tanggal verifikasi: 2026-11-06
Lingkungan: pengembangan lokal (`sentinelpay-postgres-1`, `sentinelpay` /
`sentinelpay_test`, Redis 7 DB 1). Tidak ada deployment publik.

Laporan ini merangkum hasil asesmen dan implementasi perluasan kematangan
rekayasa. Setiap klaim di bawah dapat ditelusuri ke kode, migrasi, tes, atau
perintah yang tercantum di [PROGRESS.md](PROGRESS.md).

---

## 1. Ringkasan eksekutif

SentinelPay sudah memiliki inti fintech yang berfungsi: autentikasi sesi,
otorisasi RBAC granular, ledger double-entry append-only, transfer/deposit/
withdrawal/reversal idempoten, refund dengan pemisahan tugas, KYC manual,
skoring risiko, support, rekonsiliasi, dan operasi admin. Perluasan kematangan
menambahkan lapisan tata kelola data, event-driven architecture, BI, workflow
persetujuan berlapis, tata kelola TI, release engineering, dan bukti kualitas.

Status akhir:

- 18 migrasi additive (`001`–`018`) diterapkan dengan checksum dan advisory lock.
- 52 tes unit API, 63 tes E2E API (14 berkas, berjalan sekuensial), 61 tes unit
  web, dan 22 pemeriksaan relay outbox semuanya lulus.
- Typecheck, lint, build API/web, audit dependensi produksi, dan validasi
  compose produksi lulus.
- Drill backup terenkripsi dan restore ke database terisolasi berhasil dengan
  invarian ledger, row count, dan checksum migrasi yang cocok.
- Tidak ada halaman kosong, integrasi palsu, metrik produksi simulasi, atau
  klaim keamanan yang tidak diverifikasi.
- Tidak ada deployment publik; aktivasi produksi tetap memerlukan otorisasi
  pemilik dan penyelesaian [PRODUCTION_CHECKLIST.md](PRODUCTION_CHECKLIST.md).

Kematangan keseluruhan: **Level 3 dari 5 (Defined)** dengan beberapa area
mendekati Level 4 (Measured). Area yang masih tertahan adalah continuity
(tanpa PITR/off-host backup), release automation (tanpa canary/rollback
otomatis), dan cakupan pengujian non-fungsional (belum ada mutation testing,
automated visual regression, atau audit screen reader).

---

## 2. Penilaian kematangan per area

Skala: 1 Initial, 2 Developing, 3 Defined, 4 Measured, 5 Optimizing.

| Area | Level | Bukti | Kesenjangan utama |
|---|---|---|---|
| Tata kelola data & privasi | 3.5 | Consent, DSR export/erasure, retensi, data access log, masking PII, anonimisasi non-finansial | Belum ada penemuan PII otomatis atau alat DPO eksternal |
| Event-driven architecture | 3.5 | Outbox transaksional, receipt konsumen, retry/backoff, DLQ, replay, HMAC, heartbeat worker | Satu worker; belum ada schema registry penuh |
| Business continuity | 3 | Backup terenkripsi, drill restore nyata, RTO/RPO terdokumentasi | Tidak ada PITR/WAL archiving; backup off-host & KMS eksternal |
| Performa & skalabilitas | 3 | Benchmark query/HTTP, indeks terukur, cache Redis, uji konkurensi | Dataset kecil; belum ada soak test atau uji kapasitas produksi |
| Workflow persetujuan | 3.5 | Maker-checker refund, multi-level approval, limit, delegasi, expiry, SoD, audit | Lingkup refund, bukan mesin workflow generik |
| Business intelligence | 3 | KPI operasional vs akuntansi, data PostgreSQL nyata, filter tanggal, ekspor CSV | Cache 30 detik; belum ada scheduled report |
| Tata kelola API | 3 | OpenAPI `/docs`, prefix versi, registry webhook, signature, delivery tracking, rate limit | Belum ada kebijakan deprecation/lifecycle otomatis |
| Fraud lanjutan | 3 | Velocity, skor aturan, sinyal perangkat, explainability, kasus, eskalasi | Berbasis aturan; tidak ada klaim ML/AI |
| Quality engineering | 3.5 | Unit, integrasi/E2E, invarian finansial, RBAC/ownership, audit dependensi | Belum ada property-based, mutation, visual regression, atau a11y otomatis |
| Lokalisasi & aksesibilitas | 3 | ID/EN, `Asia/Jakarta`, Intl, kontras WCAG terukur, keyboard, reflow 390px | Belum diuji dengan screen reader; bukan sertifikasi |
| Release engineering | 2.5 | Feature flag, validasi konfigurasi, riwayat rilis, CI, compose produksi | Canary/rollback otomatis dan environment promotion belum ada |
| Tata kelola & kontrol | 3 | Access review, risk register, change request, control evidence, incident, privileged activity | Sebagian besar API-only, belum ada UI khusus |
| Review rekayasa akhir | 4 | Audit duplikasi/dependensi, perbaikan bug nyata, seluruh suite dijalankan | Walkthrough browser admin belum menyeluruh |

---

## 3. Kemampuan yang diimplementasikan

### 3.1 Tata kelola data & privasi
- Klasifikasi PII terpusat di `apps/api/src/common/privacy/pii.ts` dengan
  masking email, nama, akun, dan IP serta redaksi log.
- Consent per jenis (`TERMS_OF_SERVICE`, `PRIVACY_POLICY`, `MARKETING`,
  `ANALYTICS`, `DATA_SHARING`) dengan riwayat.
- Permintaan data subject: ekspor dan erasure, memerlukan step-up, ditinjau
  admin, dan tidak pernah menghapus ledger/transaksi/refund.
- Kebijakan retensi dengan dry-run default dan konfirmasi eksplisit; tabel
  finansial/audit dikecualikan.
- `data_access_logs` mencatat akses admin terhadap data subjek.
- UI nasabah `/privacy` dan UI admin `/admin/privacy` (permintaan, retensi,
  log akses) memakai data nyata.

### 3.2 Event-driven architecture
- `event_outbox` ditulis dalam transaksi PostgreSQL yang sama dengan mutasi
  finansial; tidak ada fire-and-forget untuk transaksi uang.
- Worker terpisah `apps/api/scripts/outbox-worker.mjs`: klaim batch, retry
  dengan backoff, DLQ, pemulihan klaim basi, heartbeat di `system_settings`.
- Pengiriman webhook HMAC-SHA256 (`X-SentinelPay-Signature: t=…,v1=…`),
  envelope berversi, ID peristiwa, dan receipt konsumen untuk idempotensi.
- Replay outbox/delivery dan replay dead-letter melalui endpoint admin.
- Verifikasi nyata: `pnpm --filter @sentinelpay/api verify:outbox` (22/22).

### 3.3 Business continuity
- `scripts/backup-restore-drill.mjs`: backup `pg_dump` terenkripsi, restore ke
  database drill terisolasi, verifikasi row count, checksum migrasi, dan
  invarian ledger.
- Dokumentasi RTO/RPO, prosedur restore, dan peringatan agar tidak menguji
  restore ke produksi di [BACKUP_AND_RESTORE.md](BACKUP_AND_RESTORE.md).

### 3.4 Performa & skalabilitas
- Indeks baru untuk transaksi, wallet, alert AML, notifikasi, refund, outbox,
  risk assessment, dan compliance SLA (migrasi `014`–`018`).
- Benchmark query nyata dan uji beban HTTP di [PERFORMANCE.md](PERFORMANCE.md).
- Cache Redis 30 detik untuk overview BI; pool PostgreSQL maksimum 20.
- Readiness/liveness dan metrik operasional in-process.

### 3.5 Workflow persetujuan
- Refund maker-checker: support mengajukan, finance menyetujui, operations
  memproses; permintaan dan persetujuan tidak dapat dilakukan orang yang sama.
- Multi-level approval (`refund_approvals`), batas nominal, delegasi
  (`refund_approval_delegations`), expiry, dan audit.
- Penerapan juga dijaga di service dan constraint database.

### 3.6 Business intelligence
- `/admin/bi`: volume transaksi, revenue/fee, aktivitas nasabah, KPI finansial,
  statistik fraud, dan metrik operasional dengan filter tanggal.
- Definisi operasional dan akuntansi dipisahkan secara eksplisit.
- Ekspor CSV memerlukan `bi:read` + `reports:export`; cache 30 detik.

### 3.7 Tata kelola API
- OpenAPI/Swagger di `/docs`, prefix `/api/v1`.
- Registry webhook, rotasi secret, signature verification, delivery tracking,
  replay, dan rate limiting Redis.

### 3.8 Fraud lanjutan
- Skor risiko berbasis aturan: nilai tinggi, velocity, beneficiary baru,
  perangkat baru, kegagalan terakhir, dan riwayat flag.
- Sinyal perangkat/sesi, explainability (faktor skor), alert AML, kasus
  compliance, eskalasi, dan pembekuan akun.
- Tidak ada klaim deteksi berbasis AI/ML.

### 3.9 Quality engineering
- 52 unit test API, 63 E2E API (auth, transfer, refund, KYC, compliance,
  privacy, BI, governance, releases, outbox, RBAC), 61 unit test web.
- Invarian finansial: jurnal harus seimbang, idempotensi transfer, ownership
  dan otorisasi diuji.
- `pnpm audit --prod` bersih; advisory dev `minimatch` dilacak.
- Belum ada property-based/mutation/visual regression/a11y otomatis; ini
  dicatat sebagai utang teknis, bukan diklaim selesai.

### 3.10 Lokalisasi & aksesibilitas
- Kamus Inggris-kunci dengan terjemahan Indonesia, `Asia/Jakarta`, format Intl.
- Skip link, landmark, caption tabel, `aria-live`, label form, kontrol native,
  focus-visible, reflow 390px, dan reduced motion.
- Kontras diukur dan tiga kegagalan AA diperbaiki; rincian di
  [ACCESSIBILITY.md](ACCESSIBILITY.md).

### 3.11 Release engineering
- Feature flag (`bi.advanced_analytics`), riwayat rilis, validasi konfigurasi,
  pemisahan environment melalui env/compose, dan audit rilis.
- CI menjalankan typecheck, lint, unit, E2E, build API, dan verifikasi outbox.
- Canary dan rollback otomatis belum diimplementasikan.

### 3.12 Tata kelola & kontrol
- Access review (self-review diblokir), risk register, change request dengan
  keputusan/implementasi, security controls, incident, dan privileged activity.
- Sebagian besar permukaan ini API-only dan diuji E2E.

### 3.13 Review rekayasa akhir
- Dependensi tak terpakai (`@nestjs/observe`, `@nestjs/mau`) dihapus setelah
  dipastikan tidak diimpor.
- Klaim dokumentasi palsu tentang instrumentasi Observe dikoreksi.
- Bug nyata `column reference "id" is ambiguous` pada admin privacy diperbaiki
  dan diverifikasi lewat API serta browser.
- Race teardown E2E diperbaiki dengan menjalankan berkas secara sekuensial.

---

## 4. File utama

Backend (`apps/api/src`):
- `privacy/` — `privacy.service.ts`, `privacy.controller.ts`,
  `admin-privacy.controller.ts`, DTO.
- `events/` — `outbox.service.ts`, `webhooks.service.ts`, controller admin.
- `bi/` — `bi.service.ts`, `admin-bi.controller.ts`, DTO.
- `governance/` — `governance.service.ts`, `admin-governance.controller.ts`.
- `releases/` — `releases.service.ts`, `admin-releases.controller.ts`.
- `common/privacy/pii.ts` — masking dan redaksi log.
- `risk/`, `refunds/`, `operations/` — perluasan skor, approval, metrik.
- `migrations/014`–`018` — skema baru additive.
- `scripts/outbox-worker.mjs`, `verify-outbox.mjs`, `bench-db.mjs`,
  `load-test.mjs`.

Frontend (`apps/web/src`):
- `features/privacy/privacy-page.tsx`
- `features/admin/admin-privacy-page.tsx`
- `features/admin/admin-bi-page.tsx`
- `lib/i18n.tsx`, `index.css` dan CSS fitur (token kontras, `--brand-text`).

Infrastruktur & dokumentasi:
- `docker-compose.production.yml` (service `worker`).
- `.github/workflows/ci.yml` (build API + verifikasi outbox).
- `scripts/backup-restore-drill.mjs`.
- `docs/`: `ACCESSIBILITY.md`, `BACKUP_AND_RESTORE.md`, `DATABASE.md`,
  `DEPLOYMENT.md`, `PERFORMANCE.md`, `PRODUCTION_CHECKLIST.md`, `PROGRESS.md`,
  `SECURITY.md`, `owasp-top-10-2025.md`, `threat-model.md`.
- `apps/api/AGENTS.md`, `apps/api/README.md` diperbarui agar akurat.

---

## 5. Perubahan database

Semua perubahan additive; tidak ada migrasi destruktif.

| Migrasi | Isi |
|---|---|
| `013_extended_platform` | MFA recovery, device, KYC, risk assessment, AML alert, compliance case/note, payment favorite, transfer template, system setting, transaction attempt |
| `014_engineering_maturity` | Consent, privacy request, data access log, retention policy, `event_outbox`, consumer receipt, webhook endpoint/delivery, access review, feature flag, application release, refund approval/delegation, kolom risk/case, indeks BI |
| `015_outbox_worker_alignment` | Kolom klaim worker, receipt konsumen, status pengiriman |
| `016_refund_status_width` | Pelebaran status refund |
| `017_governance_controls` | Risk register, change request, security control, security incident |
| `018_risk_escalation` | Kolom keputusan risk, SLA case, event eskalasi |

Migrasi `014` juga menambahkan indeks untuk transaksi, wallet, alert AML,
notifikasi, dan refund. Runner memakai advisory lock dan menolak migrasi yang
sudah diterapkan bila checksum berubah.

---

## 6. Perubahan API

Modul baru/ perluasan utama:

- `GET/POST /api/v1/privacy/consents`, `GET /privacy/requests`,
  `POST /privacy/requests/export`, `POST /privacy/requests/erasure`.
- Admin privacy: ringkasan, daftar/keputusan permintaan, kebijakan retensi,
  eksekusi retensi, log akses.
- BI: `GET /admin/bi/overview`, `GET /admin/bi/export?dataset=…`.
- Events: ringkasan outbox, daftar event, replay event, daftar delivery,
  replay delivery, replay dead-letter.
- Webhooks: daftar/buat/ubah endpoint, rotasi secret.
- Governance: ringkasan, risk register, access review dan item, change request,
  controls, incident, privileged activity.
- Releases: ringkasan, daftar/buat rilis, status rilis, feature flag,
  validasi konfigurasi.
- Refund: approval berlapis, delegasi, expiry, dan proses reversal nyata.
- Risk/compliance: explainability skor, eskalasi kasus, SLA.

Semua endpoint state-changing tetap memakai CSRF, Origin check, permission
guard, dan audit. Dokumentasi OpenAPI tersedia di `/docs`.

---

## 7. Penilaian keamanan

Kontrol yang terverifikasi:

- Sesi server-side di Redis, cookie HttpOnly + `Secure` + `SameSite=Lax` +
  `__Host-` di produksi, rotasi sesi saat login, batas rolling/absolut.
- Argon2id untuk password; token reset/verifikasi di-hash, kedaluwarsa,
  sekali pakai.
- CSRF session-bound dan allowlist Origin exact.
- 32 permission, 21 definisi role, guard server-side dan katalog frontend.
- TOTP MFA dengan secret terenkripsi AES-256-GCM, recovery code sekali pakai,
  transaction PIN, dan step-up 5 menit.
- Lockout 15 menit setelah 5 kegagalan, security event, device registry.
- Pemisahan tugas refund ditegakkan di service dan constraint database.
- Isolasi portal nasabah/staf (`self:portal` hanya untuk `CUSTOMER`).
- Helmet, CORS allowlist, validasi DTO whitelist, SQL terparameterisasi,
  rate limit Redis, `no-store` pada respons terautentikasi.
- Rahasia tidak masuk git/build context; audit dependensi produksi bersih.

Sisa risiko: belum ada WAF/IDS terkelola, belum ada penetration test eksternal,
dan belum ada audit screen reader. Klaim keamanan dibatasi pada kontrol yang
diuji di repositori ini.

---

## 8. Hasil pengujian

| Pemeriksaan | Hasil |
|---|---|
| API typecheck | Lulus |
| API lint | 0 error, 0 warning (161 berkas) |
| API unit | 52/52 lulus (9 berkas) |
| API E2E | 63/63 lulus (14 berkas, sekuensial) |
| Verifikasi outbox | 22/22 lulus |
| Web typecheck | Lulus |
| Web lint | 0 masalah |
| Web unit | 61/61 lulus (13 berkas) |
| Build API | Lulus |
| Build web | Lulus; 989.70 kB minified / 254.14 kB gzip (warning ukuran) |
| Audit produksi | Tidak ada kerentanan diketahui |
| Audit penuh | 1 advisory moderate di tooling dev (`minimatch`) |
| Compose produksi | `config --quiet` lulus (postgres, redis, migrate, api1, api2, worker, nginx) |
| Image API & web | Build Docker lulus |
| Readiness | `postgres: ok`, `redis: ok` |
| Migrasi | `001`–`018` diterapkan, checksum cocok |
| Drill restore | Lulus; row count, checksum, dan invarian ledger cocok |

Catatan: E2E dijalankan sekuensial karena access review mengambil snapshot
akun staf dan dapat menahan FK saat suite paralel melakukan teardown.

---

## 9. Benchmark

Dataset benchmark: 356 pengguna, 448 transaksi, 1.050 entri ledger, 176 baris
outbox. Angka ini adalah bukti pengukuran lokal, bukan kapasitas produksi.

Query (median / p95):

| Query | Median | p95 |
|---|---|---|
| Riwayat transaksi nasabah (20 baris) | 0,040 ms | 0,050 ms |
| Daftar transaksi admin | 0,127 ms | 0,180 ms |
| Entri ledger per transaksi | 0,094 ms | 0,114 ms |
| Saldo wallet dari ledger | 0,066 ms | 0,102 ms |
| Jurnal debit/kredit | 0,058 ms | 0,073 ms |
| Klaim outbox | 0,082 ms | 0,140 ms |
| BI volume 30 hari | 0,444 ms | 0,528 ms |

HTTP:

| Endpoint | p50 | p95 | p99 | RPS |
|---|---|---|---|---|
| `GET /health/live` | 16,13 ms | 25,91 ms | 31,45 ms | 1.159 |
| `GET /health/ready` | 14,11 ms | 21,65 ms | 46,69 ms | 632 |
| `GET /wallets` | 37,08 ms | 47,31 ms | 101,27 ms | 511 |
| `GET /transactions?pageSize=20` | 22,33 ms | 27,79 ms | 34,55 ms | 434 |
| `GET /admin/bi/overview` (cache hit) | 13,83 ms | 15,14 ms | 15,51 ms | 359 |

Cache BI: panggilan pertama 30,17 ms (`cache.hit=false`), 60 panggilan
berikutnya p50 13,83 ms / p95 15,14 ms. Detail dan keterbatasan metodologi ada
di [PERFORMANCE.md](PERFORMANCE.md).

---

## 10. Backup dan pemulihan

- Backup logical `pg_dump` (custom format) + enkripsi, checksum SHA-256.
- Drill nyata: backup **0,51 detik**, restore **1,59 detik** untuk dataset
  pengembangan ~211 KB ke database `sentinelpay_restore_drill_*`.
- Verifikasi pasca-restore: row count, checksum migrasi, dan invarian ledger
  (total debit = total kredit) cocok dengan sumber.
- RPO: paling lama interval sejak backup logical terakhir (kebijakan default
  24 jam). **PITR/WAL archiving belum dikonfigurasi.**
- RTO target ≤ 60 menit untuk restore penuh dan verifikasi; angka drill di atas
  bukan klaim RTO produksi.
- Backup off-host, penyimpanan immutable, dan KMS adalah dependensi operator
  (RSK-002 di risk register).
- Tidak ada volume Docker yang dihapus dan tidak ada restore ke database
  produksi.

---

## 11. Kesiapan deployment

Siap secara konfigurasi, belum siap secara operasional penuh:

- Compose produksi memvalidasi `DATABASE_URL`, `REDIS_URL`, `SESSION_SECRET`,
  `WEB_ORIGIN`, kredensial Postgres/Redis, dan menjalankan `migrate` sebelum
  API.
- Dua replika API di belakang nginx, Redis AOF, Postgres bervolume, worker
  outbox dengan heartbeat.
- TLS terminator, domain, sertifikat, kredensial SMTP, KYC/AML provider,
  monitoring eksternal, dan backup off-host belum disediakan repositori ini.
- Bootstrap admin pertama masih berupa SQL yang direview, bukan CLI publik.
- **Belum ada deployment publik.** Diperlukan otorisasi pemilik dan checklist
  produksi.

---

## 12. Utang teknis

1. Bundle web 989,70 kB (254,14 kB gzip) di atas ambang 500 kB; perlu route-level
   code splitting.
2. Advisory moderate `minimatch` hanya di tooling dev (`@nestjs/cli`,
   `eslint`); produksi bersih.
3. Berkas legacy tak terpakai masih ada: `apps/web/src/App.tsx`, `App.css`,
   `features/auth/LoginForm.tsx`, `LoginForm.css`.
4. Worker outbox tunggal; belum ada job queue umum, scheduler UI, atau worker
   terdistribusi.
5. Governance, release, dan event-outbox administration belum memiliki UI.
6. Belum ada property-based testing, mutation testing, visual regression
   otomatis, atau audit axe/screen reader.
7. Canary dan rollback otomatis belum diimplementasikan.
8. Statement nasabah hanya CSV; belum ada PDF atau pengiriman terjadwal.
9. Refund hanya penuh; belum ada refund parsial atau refund sisi provider.
10. Tidak ada PITR/WAL archiving.
11. Walkthrough browser admin belum mencakup semua sub-halaman.
12. Role kode baru (`SUPPORT_AGENT`, `FINANCE_OFFICER`, `RISK_ANALYST`) belum
    di-seed di akun demo lokal; diuji lewat E2E.

---

## 13. Dependensi eksternal

| Kebutuhan | Status |
|---|---|
| TLS terminator & sertifikat | Operator |
| Domain dan DNS | Operator |
| Penyedia email (SMTP) | Wajib dikonfigurasi operator (`SMTP_URL`, `MAIL_FROM`) |
| SMS | Tidak didukung |
| Penyedia KYC/AML/sanctions | Belum terintegrasi (alur manual) |
| Backup off-host, immutable storage, KMS | Operator |
| Monitoring/alerting eksternal | Belum terintegrasi |
| PITR terkelola | Tidak tersedia |
| CI/CD runner | GitHub Actions (workflow tersedia) |

Tidak ada URL, akun cloud, kredensial, atau integrasi payment provider yang
dibuat-buat dalam laporan ini.

---

## 14. Limitasi eksplisit

- Angka benchmark berasal dari dataset kecil di laptop pengembangan dan tidak
  boleh dibaca sebagai kapasitas produksi.
- Evaluasi aksesibilitas berbasis perhitungan kontras dan inspeksi manual,
  bukan sertifikasi WCAG atau audit screen reader.
- Deteksi fraud berbasis aturan yang dapat dijelaskan; tidak ada klaim AI/ML.
- Governance/release/outbox sebagian besar API-only.
- Dokumen ini tidak menyatakan deployment publik, kepatuhan regulator, atau
  kesiapan produksi tanpa checklist dan otorisasi pemilik.

---

## 15. Kesimpulan

Perluasan kematangan berhasil menutup celah penting: privasi dan retensi data,
outbox transaksional dengan webhook tepercaya, BI berbasis data nyata, workflow
persetujuan berlapis, tata kelola TI, release flag, benchmark terukur, serta
drill backup/restore yang benar-benar dijalankan. Seluruh suite yang tercatat
lulus dan tidak ada kontrol keamanan yang dinonaktifkan.

Kesiapan produksi tetap bersyarat: PITR/backup off-host, penyedia email/KYC,
TLS/domain, monitoring, hardening operasional, dan otorisasi pemilik harus
diselesaikan lebih dulu.
