-- =====================================================================
-- SCHEMA DATABASE ESBE CASH RECAP (PostgreSQL)
-- Database: capstone_project
-- Sesuai dengan ERD Arsitektur Backend & QR Camera Pairing
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Hapus tabel lama jika ada (urutan penghapusan mematuhi relasi foreign key)
DROP TABLE IF EXISTS rate_limits CASCADE;
DROP TABLE IF EXISTS captures CASCADE;
DROP TABLE IF EXISTS camera_devices CASCADE;
DROP TABLE IF EXISTS pairing_codes CASCADE;
DROP TABLE IF EXISTS shift_sessions CASCADE;
DROP TABLE IF EXISTS transaction_audit_logs CASCADE;
DROP TABLE IF EXISTS duplicate_checks CASCADE;
DROP TABLE IF EXISTS transaction CASCADE;
DROP TABLE IF EXISTS ocr_extractions CASCADE;
DROP TABLE IF EXISTS payment_proofs CASCADE;
DROP TABLE IF EXISTS work_shifts CASCADE;
DROP TABLE IF EXISTS categories CASCADE;
DROP TABLE IF EXISTS payment_methods CASCADE;
DROP TABLE IF EXISTS shift_types CASCADE;
DROP TABLE IF EXISTS users CASCADE;
DROP TABLE IF EXISTS roles CASCADE;

-- ---------------------------------------------------------------------
-- 1. TABEL ROLES (Hak Akses Pengguna: Admin, Operator)
-- ---------------------------------------------------------------------
CREATE TABLE roles (
    role_id SERIAL PRIMARY KEY,
    role_name VARCHAR(50) NOT NULL UNIQUE
);

-- ---------------------------------------------------------------------
-- 2. TABEL USERS (Pengguna Sistem: Admin & Kasir Toko)
-- ---------------------------------------------------------------------
CREATE TABLE users (
    user_id SERIAL PRIMARY KEY,
    role_id INT NOT NULL REFERENCES roles(role_id) ON UPDATE CASCADE,
    fullname VARCHAR(100) NOT NULL,
    username VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    create_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------
-- 3. TABEL SHIFT_TYPES (Jenis Shift Kerja: Pagi, Siang)
-- ---------------------------------------------------------------------
CREATE TABLE shift_types (
    shift_type_id SERIAL PRIMARY KEY,
    shift_name VARCHAR(50) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL
);

-- ---------------------------------------------------------------------
-- 4. TABEL PAYMENT_METHODS (Metode Pembayaran: Tunai, Non-Tunai)
-- ---------------------------------------------------------------------
CREATE TABLE payment_methods (
    payment_method_id SERIAL PRIMARY KEY,
    method_code VARCHAR(50) NOT NULL UNIQUE,
    method_name VARCHAR(100) NOT NULL
);

-- ---------------------------------------------------------------------
-- 5. TABEL CATEGORIES (Kategori Layanan & Pengeluaran Kasir)
-- ---------------------------------------------------------------------
CREATE TABLE categories (
    category_id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

-- ---------------------------------------------------------------------
-- 6. TABEL WORK_SHIFTS (Sesi Shift Harian Buka / Tutup Kas)
-- ---------------------------------------------------------------------
CREATE TABLE work_shifts (
    work_shift_id SERIAL PRIMARY KEY,
    shift_type_id INT NOT NULL REFERENCES shift_types(shift_type_id) ON UPDATE CASCADE,
    shift_date DATE NOT NULL DEFAULT CURRENT_DATE,
    opened_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    closed_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    opened_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    closed_at TIMESTAMP,
    status VARCHAR(20) NOT NULL DEFAULT 'open'
);

-- ---------------------------------------------------------------------
-- 7. TABEL SHIFT_SESSIONS (Sesi Shift Karyawan Jaga + Heartbeat PC)
-- ---------------------------------------------------------------------
CREATE TABLE shift_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    shift VARCHAR(20) NOT NULL CHECK (shift IN ('pagi', 'siang')),
    trx_date DATE NOT NULL DEFAULT CURRENT_DATE,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------
-- 8. TABEL PAIRING_CODES (Token QR Pairing Sekali Pakai, TTL 90 Detik)
-- ---------------------------------------------------------------------
CREATE TABLE pairing_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_session_id UUID NOT NULL REFERENCES shift_sessions(id) ON DELETE CASCADE,
    employee_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------
-- 9. TABEL CAMERA_DEVICES (HP Kamera Terpasang pada Satu Shift Session)
-- ---------------------------------------------------------------------
CREATE TABLE camera_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_session_id UUID NOT NULL REFERENCES shift_sessions(id) ON DELETE CASCADE,
    employee_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    label VARCHAR(150) NOT NULL,
    user_agent TEXT,
    paired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    revoked_at TIMESTAMPTZ,
    revoked_reason VARCHAR(100)
);

-- ---------------------------------------------------------------------
-- 10. TABEL PAYMENT_PROOFS (File Bukti Pembayaran / Struk Kasir)
-- ---------------------------------------------------------------------
CREATE TABLE payment_proofs (
    proof_id SERIAL PRIMARY KEY,
    submitted_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    source_type VARCHAR(50) NOT NULL DEFAULT 'upload', -- 'upload' atau 'camera'
    storage_key VARCHAR(500) NOT NULL,
    original_filename VARCHAR(255),
    mime_type VARCHAR(100),
    file_size BIGINT,
    sha256_hash VARCHAR(64),
    image_phash VARCHAR(64),
    proof_status VARCHAR(50) NOT NULL DEFAULT 'uploaded',
    submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------
-- 11. TABEL OCR_EXTRACTIONS (Hasil Ekstraksi OCR Otomatis dari Bukti)
-- ---------------------------------------------------------------------
CREATE TABLE ocr_extractions (
    extraction_id SERIAL PRIMARY KEY,
    proof_id INT NOT NULL REFERENCES payment_proofs(proof_id) ON DELETE CASCADE,
    provider VARCHAR(50) NOT NULL DEFAULT 'tesseract',
    payment_source VARCHAR(50),
    extracted_amount NUMERIC(15, 2),
    transaction_reference VARCHAR(100),
    confidence_amount NUMERIC(5, 2),
    confidence_time NUMERIC(5, 2),
    extraction_status VARCHAR(50) NOT NULL DEFAULT 'success',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------
-- 12. TABEL TRANSACTION (Transaksi Kasir: Pemasukan & Pengeluaran)
-- ---------------------------------------------------------------------
CREATE TABLE transaction (
    transaction_id SERIAL PRIMARY KEY,
    work_shift_id INT REFERENCES work_shifts(work_shift_id) ON DELETE SET NULL,
    shift_type_id INT REFERENCES shift_types(shift_type_id) ON DELETE SET NULL,
    payment_method_id INT REFERENCES payment_methods(payment_method_id) ON DELETE SET NULL,
    payment_proof_id INT REFERENCES payment_proofs(proof_id) ON DELETE SET NULL,
    payment_source VARCHAR(50),
    category_id INT REFERENCES categories(category_id) ON DELETE SET NULL,
    created_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    confirmed_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    transaction_type VARCHAR(20) NOT NULL CHECK (transaction_type IN ('pemasukan', 'pengeluaran')),
    amount NUMERIC(15, 2) NOT NULL,
    transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
    transaction_time TIME NOT NULL DEFAULT CURRENT_TIME,
    transaction_status VARCHAR(50) NOT NULL DEFAULT 'completed',
    notes TEXT,
    external_trx_id VARCHAR(100),
    idempotency_key VARCHAR(255),
    is_duplicate BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------
-- 13. TABEL DUPLICATE_CHECKS (Pengecekan Transaksi / Bukti Ganda)
-- ---------------------------------------------------------------------
CREATE TABLE duplicate_checks (
    duplicate_check_id SERIAL PRIMARY KEY,
    proof_id INT REFERENCES payment_proofs(proof_id) ON DELETE CASCADE,
    matched_transaction_id INT REFERENCES transaction(transaction_id) ON DELETE SET NULL,
    match_method VARCHAR(50),
    similarity_score NUMERIC(5, 2),
    review_status VARCHAR(50) NOT NULL DEFAULT 'pending',
    review_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    checked_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TIMESTAMP
);

-- ---------------------------------------------------------------------
-- 14. TABEL TRANSACTION_AUDIT_LOGS (Log Riwayat Perubahan Transaksi)
-- ---------------------------------------------------------------------
CREATE TABLE transaction_audit_logs (
    audit_id SERIAL PRIMARY KEY,
    transaction_id INT NOT NULL REFERENCES transaction(transaction_id) ON DELETE CASCADE,
    user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    action VARCHAR(50) NOT NULL,
    old_values JSONB,
    new_values JSONB,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ---------------------------------------------------------------------
-- 15. TABEL CAPTURES (Foto Struk yang Diunggah oleh HP Kamera Terpairing)
-- ---------------------------------------------------------------------
CREATE TABLE captures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shift_session_id UUID NOT NULL REFERENCES shift_sessions(id) ON DELETE CASCADE,
    employee_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    camera_device_id UUID NOT NULL REFERENCES camera_devices(id) ON DELETE RESTRICT,
    payment_proof_id INT REFERENCES payment_proofs(proof_id) ON DELETE SET NULL,
    storage_key VARCHAR(500),
    original_filename VARCHAR(255),
    mime_type VARCHAR(100),
    file_size BIGINT,
    sha256_hash VARCHAR(64),
    ocr_result JSONB,
    capture_status VARCHAR(50) NOT NULL DEFAULT 'uploaded',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------
-- 16. TABEL RATE_LIMITS (Rate Limiter Berbasis Database)
-- ---------------------------------------------------------------------
CREATE TABLE rate_limits (
    rate_key VARCHAR(255) PRIMARY KEY,
    attempts INT NOT NULL DEFAULT 1,
    window_start TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
);

-- ---------------------------------------------------------------------
-- INDEXES UNTUK PERFORMA QUERY CEPAT DI BACKEND
-- ---------------------------------------------------------------------
CREATE INDEX idx_transaction_date ON transaction(transaction_date);
CREATE INDEX idx_transaction_type ON transaction(transaction_type);
CREATE INDEX idx_transaction_shift ON transaction(shift_type_id);
CREATE INDEX idx_transaction_method ON transaction(payment_method_id);
CREATE INDEX idx_transaction_status ON transaction(transaction_status);
CREATE INDEX idx_transaction_recap_composite ON transaction(transaction_status, transaction_date, shift_type_id, payment_method_id);
CREATE UNIQUE INDEX idx_transaction_idempotency ON transaction(created_by, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_payment_proofs_hash ON payment_proofs(sha256_hash);
CREATE INDEX idx_shift_sessions_employee_active ON shift_sessions(employee_id) WHERE ended_at IS NULL;
CREATE INDEX idx_pairing_codes_session_unused ON pairing_codes(shift_session_id) WHERE used_at IS NULL;
CREATE UNIQUE INDEX uq_camera_devices_active_session ON camera_devices(shift_session_id) WHERE revoked_at IS NULL;
CREATE INDEX idx_captures_session ON captures(shift_session_id, created_at DESC);
