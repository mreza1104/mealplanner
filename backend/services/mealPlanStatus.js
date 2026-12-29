// =============================================================================
// mealPlanStatus.js — Transisi status rencana makan (ACTIVE → COMPLETED/CANCELLED)
// =============================================================================
//
// Aturan:
//   1. Rencana ACTIVE yang tanggal selesainya (end_date) sudah lewat
//      otomatis menjadi COMPLETED ("Selesai").
//   2. Saat pengguna menyimpan rencana baru, rencana ACTIVE yang lama ditutup:
//        - COMPLETED  jika sudah berakhir sebelum rencana baru dimulai
//        - CANCELLED  jika masih berjalan (digantikan rencana baru)
//      Dengan begitu hanya ada SATU rencana aktif per pengguna.
//
// Tanggal "hari ini" memakai CURDATE() MySQL (zona waktu server = WIB),
// bukan toISOString() di Node yang berbasis UTC.
// =============================================================================

const db = require('../database/connection');

// Aturan 1 — dipanggil sebelum membaca data rencana (dashboard, jadwal, nutrisi)
async function closeExpiredPlans(userId, conn = db) {
    await conn.query(
        `UPDATE meal_plans SET status = 'COMPLETED'
         WHERE user_id = ? AND status = 'ACTIVE' AND end_date < CURDATE()`,
        [userId]
    );
}

// Aturan 2 — dipanggil di dalam transaksi saveMealPlan, sebelum INSERT rencana baru
async function closeActivePlansBefore(userId, newStartDate, conn = db) {
    await conn.query(
        `UPDATE meal_plans
         SET status = IF(end_date < ?, 'COMPLETED', 'CANCELLED')
         WHERE user_id = ? AND status = 'ACTIVE'`,
        [newStartDate, userId]
    );
}

module.exports = { closeExpiredPlans, closeActivePlansBefore };
