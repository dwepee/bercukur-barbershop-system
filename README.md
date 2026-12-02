# berCukur® — Full-Stack Barbershop Reservation & Operations Management System

> **An end-to-end barbershop booking and operations platform featuring account-free customer reservations, duration-aware schedule conflict prevention, a timed QRIS down-payment state machine, multi-role workspace (RBAC), and a 100% client-side Haircut Style Simulator.**

---

## Table of Contents
1. [Executive Summary & Problem Statement](#1-executive-summary--problem-statement)
2. [Core Product Pillars](#2-core-product-pillars)
3. [System Architecture & Tech Stack](#3-system-architecture--tech-stack)
4. [Engineering Highlights & Business Logic](#4-engineering-highlights--business-logic)
   - [Account-Free Booking Stepper & Interactive Timeline Grid](#41-account-free-booking-stepper--interactive-timeline-grid)
   - [Deterministic Booking State Machine & 60-Minute QRIS DP Timer](#42-deterministic-booking-state-machine--60-minute-qris-dp-timer)
   - [Role-Based Access Control (RBAC) & `finance_token` Security Gate](#43-role-based-access-control-rbac--finance_token-security-gate)
   - [Historical Price Snapshots](#44-historical-price-snapshots)
   - [100% Client-Side Haircut Style Simulator](#45-100-client-side-haircut-style-simulator)
5. [Design System & UI/UX Philosophy](#5-design-system--uiux-philosophy)
6. [Repository Structure](#6-repository-structure)
7. [Local Setup & Installation Guide](#7-local-setup--installation-guide)
8. [Author](#8-author)

---

## 1. Executive Summary & Problem Statement

Conventional barbershops commonly manage appointments via manual chat messages, which frequently introduces operational bottlenecks:
- **Schedule Double-Booking:** Overlapping time slots caused by manual calendar checks across multiple barbers.
- **High Customer Friction:** Requiring customers to create an account, verify an email, or remember passwords just to book a haircut causes significant drop-off.
- **Unverified No-Shows:** Without an automated down-payment (DP) verification window, reserved slots remain blocked by unconfirmed bookings.
- **Commission & Revenue Discrepancies:** Price changes over time can retroactively distort historical revenue and barber commission calculations if service prices are not snapshotted at booking time.

**berCukur®** resolves these challenges by combining a **frictionless, account-free customer booking flow** with a **strictly governed operational dashboard** for Barbers, Admins, and Owners.

---

## 2. Core Product Pillars

| Audience | Key Capabilities |
| :--- | :--- |
| **Customers (Public)** | • Browse service catalog & barber availability without creating an account.<br>• Use the interactive **Style Simulator** to find top-3 matching haircuts.<br>• Book via a **3-Step Booking Stepper** with duration-aware slot locking.<br>• Track booking status in real time via a unique code (`BCK-*`) and upload 50% QRIS DP receipts within a 60-minute window. |
| **Barber** | • Dedicated operational queue displaying assigned daily appointments.<br>• Transition active appointments (`confirmed` → `in_progress` → `completed`).<br>• View customer haircut briefs generated from the Style Simulator. |
| **Admin** | • Review incoming booking requests (`pending_approval` → `awaiting_dp` or `rejected`).<br>• Verify uploaded QRIS down-payment receipts (`dp_submitted` → `confirmed`).<br>• Manage daily shop schedules and queue flow. |
| **Owner** | • Full operational oversight across barbers, services, and bookings.<br>• Unlock the **Interactive Financial Chart & Commission Analytics** via a secondary `finance_token` password gate. |

---

## 3. System Architecture & Tech Stack

**berCukur®** is structured as a clean monorepo separating the Go REST API backend from the React TypeScript single-page application.

| Layer | Technologies & Implementation |
| :--- | :--- |
| **Frontend** | **React**, **TypeScript**, **Vite**, **Tailwind CSS** |
| **Backend** | **Go (Gin Web Framework)**, RESTful JSON API, JWT Authentication Middleware |
| **Database** | **PostgreSQL** (Relational schema with transactional integrity & historical snapshots) |
| **Client-Side Engine** | Custom multi-parameter scoring algorithm powered by structured JSON (`haircutDataset.json`) |

---

## 4. Engineering Highlights & Business Logic

### 4.1 Account-Free Booking Stepper & Interactive Timeline Grid
Instead of forcing user registration, customers complete reservations through a progressive **3-step stepper**:
1. **Step 01 — Service Selection:** Multi-service selection that dynamically computes total service duration (in minutes), total price, and required 50% QRIS down payment.
2. **Step 02 — Barber & Interactive Timeline Grid:** Displays a visual time-block matrix per barber. Based on the total duration selected in Step 01, the grid automatically highlights the required consecutive time span and locks conflicting or insufficient slots (`TERISI` / `BENTROK`) to eliminate double-booking.
3. **Step 03 — Contact & Confirmation:** Collects minimal customer identifiers (name & contact), validates inputs in real time, and returns a unique tracking code (`BCK-*`).

### 4.2 Deterministic Booking State Machine & 60-Minute QRIS DP Timer
Every reservation is governed by an explicit lifecycle state machine enforced at the API level:

```text
[pending_approval] ──(Admin Approves)──▶ [awaiting_dp] ──(60m Timer Expires)──▶ [expired]
        │                                       │
 (Admin Rejects)                       (Customer Uploads QRIS)
        ▼                                       ▼
   [rejected]                            [dp_submitted] ──(Admin Verifies)──▶ [confirmed]
                                                                                   │
                                                                         (Service Execution)
                                                                                   ▼
                                                                      [in_progress] ─▶ [completed]
Automated Slot Release: Once an admin approves a booking (awaiting_dp), a 60-minute countdown timer begins. If the 50% QRIS down-payment receipt is not submitted before expiration, the booking transitions to expired and immediately releases the time block back to public availability.

4.3 Role-Based Access Control (RBAC) & finance_token Security Gate
JWT Role Isolation: Backend middleware enforces strict route-level permissions across owner, admin, and barber roles.

Secondary Financial Authentication (finance_token): Even when logged in as an Owner, accessing monthly revenue trends, cash flow breakdowns, and barber commission reports requires unlocking a secondary financial password gate (owner_finance_auths verified via bcrypt hash), issuing a scoped finance_token for financial endpoints.

4.4 Historical Price Snapshots
When a booking is created, the system persists a snapshot of the service price at that exact timestamp. If the barbershop updates service tariffs in the future, past completed transactions and historical monthly commission reports remain 100% accurate.

4.5 100% Client-Side Haircut Style Simulator
Evaluates 4 user profile parameters—Face Shape, Hair Type, Hair Length, and Desired Vibe—against a structured 30-style dataset (haircutDataset.json).

Runs completely in the client browser with zero backend API latency, outputting the Top-3 recommended hairstyles, match scores, and an actionable barber brief that customers can carry directly into their reservation.

5. Design System & UI/UX Philosophy
Dark Editorial Aesthetic: Built on a matte deep-black canvas (#050505) paired with dark charcoal surfaces (#111111–#181818) and high-contrast typography (#FFFFFF / #A3A3A3).

Strict Sharp-Corner Geometry (rounded-none): Every card, button, timeline cell, chart bar, input field, and tooltip uses crisp 90-degree edges for an editorial, precision-crafted visual identity.

Zero-Clutter & Interactive Hero: Features a cursor-tracking parallax barber centerpiece on the hero section while keeping navigation and booking actions distraction-free.

6. Repository Structure
Plaintext
bercukur/
├── backend/
│   └── bercukur-api/             # Go (Gin) REST API
│       ├── cmd/ / main.go        # Application entry point & server initialization
│       ├── internal/             # Handlers, RBAC middleware, state machine & DB queries
│       └── .env.example          # Environment variable template
├── frontend/
│   └── bercukur-web/             # React + TypeScript + Vite SPA
│       ├── public/images/        # Hero character & static visual assets
│       ├── src/                  # Booking Stepper, Timeline Grid, Style Simulator, Dashboards & Financial Chart
│       └── package.json          # Frontend dependencies & scripts
├── .gitignore
└── README.md
7. Local Setup & Installation Guide
Prerequisites
Go 1.21+

Node.js 18+ and npm

PostgreSQL 14+

Step 1: Clone the Repository
Bash
git clone [https://github.com/dwepee/bercukur-barbershop-system.git](https://github.com/dwepee/bercukur-barbershop-system.git)
cd bercukur-barbershop-system
Step 2: Configure & Start the Backend (bercukur-api)
Bash
cd backend/bercukur-api
cp .env.example .env
# Update .env with your PostgreSQL connection string (DSN) and JWT secret
go mod download
go run .
The Go/Gin API server will start on http://localhost:8080.

Step 3: Start the Frontend (bercukur-web)
Open a second terminal window:

Bash
cd frontend/bercukur-web
npm install
npm run dev
Open http://localhost:5173 in your browser to explore the public landing page, Booking Stepper, Style Simulator, and role-based dashboards.

8. Author
Aryo Dwipa Maulana

Undergraduate Informatics Student — Telkom University

GitHub: @dwepee