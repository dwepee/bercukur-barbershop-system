# DESIGN.md — berCukur® Full Frontend UI/UX & Anti-Clutter Specification

## 1. Tujuan & Cakupan (Full Frontend Execution)
Dokumen ini menjadi panduan desain dan arsitektur antarmuka **seluruh frontend `berCukur®`** (Landing Page publik + Portal Staf/Admin/Owner) yang dieksekusi penuh oleh **Antigravity** di atas kontrak backend `bercukur-api` (`@BACKEND_STRUCTURE.md` & `@CONSTRAINTS.md`).

- **Stack Target:** React 19 + TypeScript + Vite + Tailwind CSS v4.
- **Prinsip Utama (Zero-Clutter & Anti-AI-Slop):**
  - **Hapus semua teks penjelas/note berbasa-basi.** User harus paham konteks dalam ≤ 2 detik lewat hierarki visual, label ringkas, dan komponen interaktif—bukan paragraf panjang atau catatan kaki penuh teks.
  - **Maksimal 1 baris mikro-copy per komponen:** Subjudul panel, deskripsi layanan, atau status cukup 1 kalimat pendek (≤ 10–12 kata) atau langsung diganti badge/angka terstruktur.
  - **Dilarang menambahkan note dekoratif/edukatif yang tidak diminta** (seperti tips panjang, banner penjelasan alur berulang-ulang, atau teks pengisi ruang kosong).

---

## 2. Identitas Visual & Sistem Desain (Dark Editorial Minimal)
Menghindari klise barbershop tradisional (tekstur kayu, kulit cokelat, ornamen vintage) maupun UI SaaS ramai penuh kotak/teks.

- **Palet Warna:**
  - Canvas Utama: `#050505` / `#0C0C0C` (Matte Deep Black)
  - Glass Surface / Drawer: `rgba(10, 10, 10, 0.88)` + `backdrop-blur-xl`
  - Teks Utama: `#FFFFFF`
  - Teks Sekunder: `#D7E2EA` (`65%–75%` opacity — khusus label & angka pendukung)
  - Border & Divider: `1px solid rgba(255, 255, 255, 0.12)`
  - Badge Status Minimal (1 kata):
    - `ready` -> `Ready` (putih / titik emerald halus)
    - `busy` -> `Busy` (amber lembut)
    - `off` -> `Off` (muted `35%`)
- **Tipografi & Kepadatan Teks:**
  - Heading: `HelveticaNowDisplay-Medium` / `Kanit` / Inter (`-0.02em`)
  - Body & Angka: `HelveticaNowDisplayW01-Rg` / Inter dengan `tabular-nums` untuk harga, jam, durasi, dan kode booking.
  - **Aturan Kepadatan Teks (Strict):**
    - Tidak ada blok paragraf > 2 baris di seluruh aplikasi.
    - Ganti penjelasan panjang dengan **label pasangan key-value**, **badge status**, **stepper visual**, atau **angka langsung**.

---

## 3. Arsitektur Halaman & Navigasi (Public Landing + Staff Workspace)

### A. Public Landing Page (Single-Viewport + Focus Drawers)
Menjaga kanvas utama tetap bersih, lega, dan bebas scroll panjang:

1. **Fixed Minimal Navbar (`Navbar.tsx`):**
   - Kiri: `berCukur® ✺` (reset ke home).
   - Tengah: `Layanan`, `Kapster`, `Jadwal`, `Lacak`, `Style Guide`.
   - Kanan: CTA `Booking sekarang` + akses sekunder `Portal Tim` (di menu/footer agar tidak mengganggu fokus pelanggan).
2. **Editorial Hero (`App.tsx`):**
   - Latar penuh layar `BarberCharacterCanvas` (interaktif *mouse scrub*, patuh `prefers-reduced-motion`).
   - **1 Baris Intro Pendek:** `berCukur® · Reservasi & Manajemen Barbershop` (tanpa paragraf pembuka bertele-tele).
   - **1 Headline Utama (Typewriter):** `Pilih kapster, kunci jadwalmu. Tanpa buat akun.`
   - **Action Pills Ringkas:**
     - Primary (Solid White): `Ajukan booking`, `Cek jadwal`, `Lacak booking`, `Layanan`
     - Secondary (Outline): `Style Simulator`, `booking@bercukur.id` (klik salin)

### B. 6 Drawer / Modal Panel Pelanggan (Ringkas & To-The-Point)
Setiap panel memakai header minimal (**Judul + maksimal 6–8 kata subjudul**) dan langsung masuk ke kontrol interaktif:

1. **`services` (Katalog Layanan):**
   - List bersih: `Nama Layanan`, `Durasi (mnt)`, `Harga`, `DP 50%`, dan tombol `Pilih`.
   - Deskripsi layanan maksimal **1 kalimat singkat** (≤ 10 kata), tanpa catatan syarat panjang.
2. **`barbers` (Kapster):**
   - Nama, spesialisasi (≤ 4 kata), badge status (`Ready` / `Busy` / `Off`), tombol `Jadwal` & `Booking` (nonaktif jika `Off`).
3. **`schedule` (Cek Jadwal Kapster — BR-02):**
   - Filter `Kapster` + `Tanggal` -> Grid slot jam (`10:00–20:00 WIB`) dengan status visual langsung (`Tersedia` / `Terisi`). Klik slot kosong langsung menuju form booking.
4. **`booking` (Booking Tanpa Login — BR-01, BR-03, BR-06):**
   - Form ringkas: `Nama`, `WhatsApp`, `Layanan`, `Kapster`, `Tanggal`, `Jam`.
   - Bar ringkasan 1 baris: `Total Rp XX.000 · DP 50% (setelah ACC) Rp XX.000`.
   - Layar sukses: Kartu besar `Kode Booking (BCK-XXXX)` + tombol `Salin Kode` & `Lacak Status` (tanpa teks instruksi panjang).
5. **`track` (Lacak & Bukti DP QRIS — BR-04):**
   - Input `Kode Booking` -> Visual stepper 6 tahap (`pending_approval` → `awaiting_dp` → `dp_submitted` → `confirmed` → `in_progress` → `completed`).
   - Khusus saat `awaiting_dp`: tampilkan **QRIS**, badge countdown **60 menit**, nominal **DP 50%**, dan tombol **Unggah Bukti**.
   - **Wajib hapus** seluruh tombol debug/simulasi admin dari tampilan publik.
6. **`simulator` (Interactive Style Simulator — 100% Client-Side):**
   - Membaca `@src/data/haircutDataset.json` (30 potongan pria) tanpa request backend.
   - **4 Parameter Inti (Single-Tap Chips):** `Bentuk Wajah`, `Tipe Rambut`, `Panjang Rambut`, `Vibe`. (Tampilkan *hint* hanya saat hover/pilih atau 3–5 kata singkat).
   - Output: **Top 3 Rekomendasi** berisi `Nama Gaya`, `Skor %`, `1 kalimat alasan`, `Maintenance`, `Brief Kapster` (1 klik salin), dan tombol opsional `Booking`.

---

## 4. Arsitektur Workspace Internal (`Portal Tim` — Terpisah dari Landing Page)
Saat seluruh frontend dikerjakan 100% oleh Antigravity, rute/tampilan staf dipisahkan bersih dari landing page publik (`/staff/login` dan `/staff/*` atau state workspace terpisah setelah autentikasi JWT):

1. **Staff Sign-In (`StaffLoginModal` / `/staff/login`):**
   - Input `Email / Username` + `Password` -> `POST /api/v1/auth/login`.
   - Mengarahkan otomatis berdasarkan `role` (`owner`, `admin`, `barber`).
2. **Barber Workspace (`role: barber`):**
   - Antrean pelanggan hari ini milik kapster bersangkutan (`confirmed` -> tombol `Mulai`, `in_progress` -> tombol `Selesai`), ditambah kartu ringkas jumlah pelanggan & total pendapatan.
3. **Admin Workspace (`role: admin`):**
   - Toggle cepat status kapster (`Ready` / `Busy` / `Off`), timeline slot harian, antrean persetujuan `pending_approval` (Terima / Tolak), verifikasi bukti QRIS `dp_submitted` (Sah / Tolak), dan aksi resolusi bentrok (ubah jam/kapster).
4. **Owner Workspace (`role: owner`):**
   - Seluruh kontrol operasional Admin + CRUD Layanan & Tarif, manajemen akun Admin/Barber, serta gerbang verifikasi password keuangan (`finance_token`) untuk laporan bulanan, pengeluaran operasional, dan komisi manual.