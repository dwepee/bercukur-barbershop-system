# BACKEND_STRUCTURE.md — Kontrak & Struktur Sistem `bercukur-api`

Dokumen ini merangkum arsitektur backend **Go + Gin + GORM + PostgreSQL (`bercukur-api`)**, aturan bisnis (PRD v1.0), serta pemetaan endpoint agar kode frontend di **Antigravity** langsung kompatibel tanpa perlu merombak struktur data saat integrasi API.

---

## 1. Arsitektur & Konvensi Backend
- **Stack:** Go + Gin Web Framework + GORM + PostgreSQL.
- **Pola Direktori Backend:** `internal/handlers`, `internal/services`, `internal/models`, `internal/middleware`, `internal/routes`, `internal/database`.
- **Prefix API:** `/api/v1`
- **Autentikasi & Otorisasi (RBAC):**
  - **Publik (Tanpa Login):** Akses katalog layanan, profil kapster, cek jadwal slot, pengajuan booking baru, pelacakan status via `booking_code`, dan unggah bukti DP QRIS.
  - **JWT Auth (`Authorization: Bearer <token>`):** Digunakan oleh peran `owner`, `admin`, dan `barber` setelah login internal.
  - **Owner Finance Gate (`finance_token`):** Token kedua khusus `owner` untuk modul keuangan (tidak terekspos di landing page publik).

---

## 2. Domain Model & Aturan Bisnis Inti (PRD v1.0)

### A. Peran Pengguna (RBAC)
1. **`customer` (Publik):** Tanpa akun. Identitas dicatat lewat `customer_name`, `customer_phone` (WhatsApp), dan `booking_code` unik (`BCK-XXXX`).
2. **`barber` (Kapster):** Login internal; mengelola progres sesi layanan (`confirmed` -> `in_progress` -> `completed`) dan melihat rekap komisi pribadi.
3. **`admin`:** Login internal; mengatur status kapster (`ready`, `busy`, `off`), menyetujui/menolak booking, memverifikasi bukti transfer DP QRIS, dan resolusi bentrok jadwal.
4. **`owner`:** Akses penuh seluruh modul operasional, manajemen staf/layanan, dan modul keuangan.

### B. Aturan Bisnis yang Wajib Tercermin di UI
- **BR-01 (No-Login Booking):** Jangan pernah memaksa pelanggan mendaftar/login untuk booking atau melacak status.
- **BR-02 (Cek Jadwal Kapster):** Slot jam dianggap terisi jika pada `(barber_id, booking_date, time_slot)` terdapat booking dengan status aktif (`pending_approval`, `awaiting_dp`, `dp_submitted`, `confirmed`, `in_progress`). Kapster dengan status `off` tidak dapat dipilih untuk booking baru.
- **BR-03 & BR-04 (DP 50% QRIS & Batas Waktu 60 Menit):**
  - Pelanggan **tidak** diminta bayar DP saat submit form awal (`pending_approval`).
  - DP 50% dibayar via QRIS setelah admin menyetujui jadwal (`awaiting_dp`), dengan batas waktu unggah bukti **60 menit** sebelum otomatis menjadi `expired`.
- **BR-06 (Price Snapshot):** `locked_price` dan `dp_amount` (50%) dikunci saat booking dibuat agar perubahan harga layanan di masa depan tidak mengubah transaksi berjalan.

### C. State Machine Status Booking
```text
pending_approval ──(Admin approve)──> awaiting_dp ──(Customer upload QRIS)──> dp_submitted ──(Admin verify)──> confirmed ──> in_progress ──> completed
       │                                   │                                        │
  (Admin reject)                    (Timeout > 60m)                          (Bukti ditolak)
       ▼                                   ▼                                        ▼
   [rejected]                          [expired]                        [awaiting_dp / rejected]
```

---

## 3. Pemetaan Kebutuhan Data Landing Page ke Endpoint Backend

| Fitur Landing Page | Mode Tahap Ini (Design) | Target Endpoint `bercukur-api` | Payload / Field Utama |
| :--- | :--- | :--- | :--- |
| Katalog Layanan | Mock Service Adapter | `GET /api/v1/services` | `id`, `name`, `summary`, `duration_minutes`, `price`, `is_active` |
| Daftar & Status Kapster | Mock Service Adapter | `GET /api/v1/barbers` | `id`, `name`, `role`, `specialty`, `experience_years`, `status` (`ready`/`busy`/`off`) |
| Cek Jadwal Slot | Mock Service Adapter | `GET /api/v1/schedules?barber_id=&date=` | `barber_id`, `date`, `slots[]` (`time_slot`, `is_available`, `status`) |
| Ajukan Booking Tanpa Login | Mock Service Adapter | `POST /api/v1/bookings` | Req: `customer_name`, `customer_phone`, `service_id`, `barber_id`, `booking_date`, `time_slot` -> Res: `booking_code`, `locked_price`, `dp_amount`, `status` |
| Lacak Kode Booking | Mock Service Adapter | `GET /api/v1/bookings/:code` | `booking_code`, `customer_name`, `service`, `barber`, `booking_date`, `time_slot`, `locked_price`, `dp_amount`, `status`, `dp_expires_at`, `dp_proof_url` |
| Unggah Bukti DP QRIS | Mock Service Adapter | `POST /api/v1/bookings/:code/dp-proof` | `multipart/form-data` (`proof_file`) -> mengubah status ke `dp_submitted` |
| Portal Tim (Login Pekerja) | UI Form Siap Pakai | `POST /api/v1/auth/login` | Req: `email` / `username`, `password` -> Res: `token`, `user` (`id`, `name`, `role`) |
| Interactive Style Simulator | **100% Client-Side Permanen** | *Tidak ada (Static JSON)* | Membaca `src/data/haircutDataset.json` secara lokal di browser |

---

## 4. Saran Struktur Folder Frontend (Siap Integrasi)
```text
src/
├── data/
│   ├── barbershopData.ts       # Tipe data selaras backend & mock fallback sementara
│   └── haircutDataset.json     # 30 dataset gaya rambut + 4 parameter inti (client-side)
├── services/
│   └── apiClient.ts            # Adapter tunggal (saat ini mock, nanti tinggal switch ke fetch API)
├── hooks/
│   └── useTypewriter.ts
├── components/
│   ├── BarberCharacterCanvas.tsx
│   ├── Navbar.tsx
│   ├── BookingPanels.tsx
│   ├── StyleSimulatorPanel.tsx # Komponen terpisah untuk Style Simulator (opsional)
│   └── StaffLoginModal.tsx     # Portal login pekerja terpisah
├── App.tsx
├── index.css
└── main.tsx
```
