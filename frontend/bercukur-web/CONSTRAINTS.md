# CONSTRAINTS.md — Aturan Eksekusi & Batasan Proyek untuk Antigravity

Dokumen ini berisi aturan ketat (*guardrails*) yang **wajib dipatuhi** saat membangun frontend `berCukur®` agar tetap berada dalam kendali arsitektur proyek dan tidak keluar jalur.

---

## 1. Batasan Ruang Lingkup (Scope Boundaries)
1. **Fokus Landing Page Saja:** Jangan membangun halaman dashboard internal `Owner`, `Admin`, `Barber`, ataupun modul laporan keuangan (`ManualCommission`, `OperationalExpense`, `finance_token`) pada tahap ini.
2. **Akses Pekerja Hanya Sebatas Pintu Masuk Login:** Sediakan hanya tautan tersembunyi (`Portal Tim`) dan modal/halaman form login (`Email/Username` + `Password`) tanpa menampilkan kontrol simulasi admin/kapster di halaman publik.
3. **Interactive Style Simulator Bersifat Opsional & Client-Side Murni:**
   - Wajib menggunakan `src/data/haircutDataset.json` yang sudah disediakan dengan **4 parameter inti saja** (`face_shape`, `hair_type`, `hair_length`, `vibe`).
   - Dilarang menambah parameter baru yang membingungkan pengguna atau membuat endpoint/request backend untuk fitur ini.
   - Pelanggan **tidak wajib** menggunakan Style Simulator untuk bisa melakukan booking.

---

## 2. Batasan Arsitektur & Integrasi Kode
4. **Decoupled Data Layer (Jangan Hardcode API URL Langsung di Komponen UI):**
   - Seluruh pemanggilan data layanan, kapster, jadwal, booking, dan pelacakan kode harus melewati layer `src/services/apiClient.ts` menggunakan tipe data yang sudah disesuaikan dengan kontrak `bercukur-api` (`snake_case` mapper atau interface konsisten).
   - Gunakan environment variable `VITE_API_BASE_URL` untuk kesiapan integrasi backend.
5. **Kepatuhan Terhadap Aturan Bisnis PRD v1.0:**
   - Dilarang mewajibkan pembuatan akun atau login untuk pelanggan (`BR-01`).
   - Dilarang menampilkan form upload bukti DP sebelum status reservasi mencapai `awaiting_dp` (`BR-03`).
   - Pastikan perhitungan DP selalu mengunci `50%` dari `locked_price` (`BR-06`).
   - Nonaktifkan opsi booking pada kapster dengan status `off` dan slot jam yang sudah terisi (`BR-02`).
6. **Hapus Kontrol Debug/Simulasi Publik:**
   - Jangan menyertakan tombol *"Simulasikan Admin: Setujui Jadwal / Verifikasi DP"* atau sejenisnya pada antarmuka publik pelanggan.

---

## 3. Batasan UI/UX & Desain
7. **Jaga Identitas Visual Anti-Mainstream & Clean:**
   - Pertahankan tema gelap `#050505` / `#0C0C0C`, tipografi bersih, tombol *pill* kontras tinggi, dan arsitektur *drawer/modal panels* di atas kanvas interaktif.
   - Dilarang mengubah desain menjadi *template* barbershop konvensional berwarna cokelat/emas atau menambahkan dekorasi visual berlebihan ("AI slop").
8. **Responsif Mobile-First & Aksesibilitas:**
   - Seluruh panel modal/drawer harus nyaman digunakan di layar mobile (`rounded-t-2xl` bottom sheet) maupun desktop (`md:rounded-2xl` centered modal), mendukung tombol `Escape` untuk menutup panel, dan menghormati `prefers-reduced-motion`.
