// =============================================================================
// seed_demo_user.js — Data dummy lengkap untuk akun demo (user@demo.com)
// =============================================================================
//
// Cara pakai (dari folder backend):
//     node database/seed_demo_user.js
//
// Skrip ini AMAN dijalankan ulang: seluruh data milik user@demo.com dihapus
// dulu, lalu diisi ulang. Akun lain tidak disentuh. Jika akun belum ada,
// akun dibuat dengan password "password123".
//
// Yang diisi:
//   1. Profil keluarga (4 orang) — target gizi dihitung dengan rumus aplikasi
//      sendiri (Mifflin-St Jeor, familyController.calculateDailyNeeds)
//   2. Anggaran mingguan, preferensi (favorit & pantangan), peralatan dapur
//   3. Stok dapur (termasuk stok menipis & bahan yang hampir kedaluwarsa)
//   4. Rencana makan AKTIF mulai hari ini + daftar belanja (sebagian sudah dibeli)
//   5. Riwayat rencana ±4,5 bulan ke belakang (Selesai & satu Dibatalkan)
//   6. Riwayat optimasi (optimization_runs), termasuk satu percobaan INFEASIBLE
//
// Semua menu & biaya DIHASILKAN OLEH SOLVER MILP yang sebenarnya
// (services/recommendationService.generateRecommendation), bukan angka karangan.
// Rencana riwayat dibuat dengan solver yang sama lalu tanggalnya digeser ke
// masa lalu, sehingga biaya, nutrisi, dan daftar belanja tetap konsisten.
// =============================================================================

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const bcrypt = require('bcrypt');
const db = require('./connection');
const { calculateDailyNeeds } = require('../controllers/familyController');
const { generateRecommendation } = require('../services/recommendationService');

const DEMO_EMAIL = 'user@demo.com';
const DEMO_NAME = 'User Demo';
const DEMO_PASSWORD = 'password123';

// ── Data profil ──────────────────────────────────────────────────────────────
const FAMILY = [
    { name: 'Ayah (Budi)', age: 40, gender: 'MALE', weight: 72, height: 170, activity_level: 'MODERATELY_ACTIVE' },
    { name: 'Ibu (Sari)', age: 37, gender: 'FEMALE', weight: 58, height: 158, activity_level: 'LIGHTLY_ACTIVE' },
    { name: 'Kakak (Dimas)', age: 13, gender: 'MALE', weight: 42, height: 152, activity_level: 'VERY_ACTIVE' },
    { name: 'Adik (Nayla)', age: 8, gender: 'FEMALE', weight: 25, height: 125, activity_level: 'MODERATELY_ACTIVE' },
];

const BUDGET = { amount: 600000, period: 'WEEKLY', days: 7 };

// Nama bahan harus sama persis dengan tabel ingredients
const PREFERENCES = [
    ['Ayam', 'FAVORITE'], ['Tempe', 'FAVORITE'], ['Tahu', 'FAVORITE'],
    ['Bayam', 'FAVORITE'], ['Telur', 'FAVORITE'],
    ['Udang', 'AVOID'], ['Cumi-cumi', 'AVOID'],          // alergi seafood
];

// Sengaja TANPA Oven, supaya tahap Rule-Based Filtering terlihat menyaring resep
const EQUIPMENT = ['Kompor Gas', 'Rice Cooker', 'Wajan', 'Panci', 'Blender', 'Kukusan', 'Talenan'];

// [nama bahan, jumlah (satuan master), stok minimum, kedaluwarsa (hari dari sekarang | null), catatan]
const INVENTORY = [
    ['Beras', 4000, 1000, null, 'Karung 5 kg'],
    ['Minyak Goreng', 1500, 500, null, null],
    ['Telur', 8, 6, 10, null],
    ['Bawang Merah', 200, 100, 20, null],
    ['Bawang Putih', 150, 100, 25, null],
    ['Garam', 400, 100, null, null],
    ['Gula Pasir', 500, 200, null, null],
    ['Kecap Manis', 300, 100, null, null],
    ['Cabai Merah', 60, 100, 4, 'Stok menipis'],
    ['Santan', 65, 200, 3, 'Sisa 1 bungkus kecil'],
    ['Tomat', 250, 0, 3, null],
    ['Tempe', 300, 0, 2, null],
    ['Tahu', 400, 0, 1, 'Segera dimasak'],
    ['Wortel', 300, 0, 6, null],
    ['Kentang', 1000, 250, 14, null],
    ['Ayam', 500, 0, 2, 'Di freezer'],
    ['Jahe', 50, 0, 15, null],
    ['Kunyit', 30, 0, 15, null],
    ['Ketumbar', 40, 0, null, null],
    ['Merica Bubuk', 30, 0, null, null],
    ['Daun Salam', 10, 0, 7, null],
    ['Oat', 500, 200, 60, null],
    ['Pisang', 4, 0, 2, null],
];

// Bobot mode = sama dengan frontend/src/pages/Recommendation.jsx (MODES)
const MODES = {
    hemat:    { cost: 0.65, nutrition: 0.15, repetition: 0.1,  preference: 0.1 },
    seimbang: { cost: 0.3,  nutrition: 0.45, repetition: 0.15, preference: 0.1 },
    praktis:  { cost: 0.35, nutrition: 0.25, repetition: 0.25, preference: 0.15 },
};

const SLOTS = ['BREAKFAST', 'LUNCH', 'DINNER'];                // = default di halaman Rancang Menu
const SLOTS_SNACK = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'];

// Rencana makan. offset = hari mulai relatif terhadap hari ini.
// Solver bersifat deterministik: input yang sama selalu menghasilkan menu yang sama.
// Agar riwayat bervariasi, tiap rencana memakai kombinasi mode / slot (dengan camilan) /
// batas pengulangan menu yang berbeda, seperti pengguna yang mengubah pengaturan.
const PLANS = [
    { offset: -135, days: 7, mode: 'hemat',    status: 'COMPLETED', maxRepeat: 2 },
    { offset: -105, days: 5, mode: 'praktis',  status: 'COMPLETED' },
    { offset: -75,  days: 7, mode: 'seimbang', status: 'COMPLETED', slots: SLOTS_SNACK },
    { offset: -45,  days: 7, mode: 'hemat',    status: 'COMPLETED' },
    { offset: -24,  days: 3, mode: 'praktis',  status: 'CANCELLED', slots: SLOTS_SNACK },  // digantikan rencana berikutnya
    { offset: -21,  days: 7, mode: 'praktis',  status: 'COMPLETED' },
    { offset: -14,  days: 7, mode: 'hemat',    status: 'COMPLETED', slots: SLOTS_SNACK },
    { offset: -7,   days: 7, mode: 'seimbang', status: 'COMPLETED', maxRepeat: 2 },
    { offset: 0,    days: 7, mode: 'seimbang', status: 'ACTIVE', purchasedItems: 5 },
];

// ── Helper tanggal (aritmetika di UTC supaya bebas pergeseran zona waktu) ─────
function addDays(ymd, n) {
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

async function getId(table, name) {
    const [rows] = await db.query(`SELECT id FROM ${table} WHERE name = ?`, [name]);
    if (!rows.length) throw new Error(`"${name}" tidak ditemukan di tabel ${table}`);
    return rows[0].id;
}

// Menjalankan solver lalu memindahkan log optimization_runs ke waktu yang ditentukan
async function runSolver(userId, params, runAt) {
    const [[{ lastRun }]] = await db.query('SELECT COALESCE(MAX(id), 0) AS lastRun FROM optimization_runs');
    const result = await generateRecommendation(userId, params);
    await db.query('UPDATE optimization_runs SET created_at = ? WHERE user_id = ? AND id > ?', [runAt, userId, lastRun]);
    return result;
}

async function main() {
    const [[{ today }]] = await db.query("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today");

    // ── 0. Akun demo ─────────────────────────────────────────────────────────
    let [[user]] = await db.query('SELECT id FROM users WHERE email = ?', [DEMO_EMAIL]);
    if (!user) {
        const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
        const [r] = await db.query("INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, 'USER')", [DEMO_NAME, DEMO_EMAIL, hash]);
        user = { id: r.insertId };
        console.log(`Akun ${DEMO_EMAIL} dibuat (id ${user.id})`);
    }
    const userId = user.id;

    // ── 1. Hapus data lama akun demo (tabel anak ikut terhapus via CASCADE) ──
    for (const t of ['meal_plans', 'shopping_lists', 'optimization_runs', 'user_inventory',
                     'user_equipment', 'user_preferences', 'user_budgets', 'family_members']) {
        await db.query(`DELETE FROM ${t} WHERE user_id = ?`, [userId]);
    }

    // ── 2. Profil keluarga, anggaran, preferensi, peralatan, stok ────────────
    for (const m of FAMILY) {
        const n = calculateDailyNeeds(m);
        await db.query(
            `INSERT INTO family_members (user_id, name, age, gender, weight, height, activity_level,
                daily_calories_target, daily_protein_target, daily_fat_target, daily_carbs_target)
             VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
            [userId, m.name, m.age, m.gender, m.weight, m.height, m.activity_level,
             n.daily_calories_target, n.daily_protein_target, n.daily_fat_target, n.daily_carbs_target]);
    }
    await db.query('INSERT INTO user_budgets (user_id, amount, period, days) VALUES (?,?,?,?)',
        [userId, BUDGET.amount, BUDGET.period, BUDGET.days]);
    for (const [name, type] of PREFERENCES) {
        await db.query('INSERT INTO user_preferences (user_id, ingredient_id, preference_type) VALUES (?,?,?)',
            [userId, await getId('ingredients', name), type]);
    }
    for (const name of EQUIPMENT) {
        await db.query('INSERT INTO user_equipment (user_id, equipment_id) VALUES (?,?)',
            [userId, await getId('equipment', name)]);
    }
    for (const [name, qty, min, expDays, notes] of INVENTORY) {
        const [[ing]] = await db.query('SELECT id, unit FROM ingredients WHERE name = ?', [name]);
        if (!ing) throw new Error(`Bahan "${name}" tidak ditemukan`);
        await db.query(
            `INSERT INTO user_inventory (user_id, ingredient_id, quantity, unit, expiration_date, minimum_stock, notes)
             VALUES (?,?,?,?,?,?,?)`,
            [userId, ing.id, qty, ing.unit, expDays == null ? null : addDays(today, expDays), min, notes]);
    }

    // ── 3. Rencana makan (dibuat oleh solver MILP) ──────────────────────────
    const summary = [];
    for (const plan of PLANS) {
        const start = addDays(today, plan.offset);
        const end = addDays(start, plan.days - 1);
        const createdAt = plan.offset === 0 ? `${today} 07:15:00` : `${addDays(start, -1)} 19:30:00`;
        const budget = Math.round(BUDGET.amount / BUDGET.days * plan.days);   // = budgetForDays() di frontend

        const result = await runSolver(userId, {
            days: plan.days, slots: plan.slots || SLOTS, budget,
            maxRepeat: plan.maxRepeat || Math.max(3, Math.ceil(plan.days / 3)),   // = default frontend
            weights: MODES[plan.mode],
        }, createdAt);
        if (!result.success) throw new Error(`Solver gagal untuk rencana mulai ${start}: ${result.message}`);

        const [p] = await db.query(
            `INSERT INTO meal_plans (user_id, start_date, end_date, total_budget, estimated_cost, status, created_at, updated_at)
             VALUES (?,?,?,?,?,?,?,?)`,
            [userId, start, end, budget, result.totalCost, plan.status, createdAt,
             plan.status === 'ACTIVE' ? createdAt : `${end} 21:00:00`]);
        const planId = p.insertId;

        for (const day of result.mealPlan) {
            const dayDate = addDays(start, day.day - 1);
            for (const [slot, meal] of Object.entries(day.meals)) {
                if (meal && meal.recipe_id) {
                    await db.query('INSERT INTO meal_plan_items (meal_plan_id, recipe_id, day_date, meal_slot) VALUES (?,?,?,?)',
                        [planId, meal.recipe_id, dayDate, slot]);
                }
            }
        }

        // Daftar belanja: riwayat = semua sudah dibeli; aktif = sebagian sudah dibeli;
        // rencana yang dibatalkan tidak sempat dibuatkan daftar belanja
        let purchased = 0;
        if (result.shoppingList.length && plan.status !== 'CANCELLED') {
            const [sl] = await db.query('INSERT INTO shopping_lists (user_id, meal_plan_id, created_at) VALUES (?,?,?)',
                [userId, planId, createdAt]);
            for (const [i, item] of result.shoppingList.entries()) {
                const isBought = plan.status !== 'ACTIVE' || i < (plan.purchasedItems || 0);
                if (isBought) purchased++;
                await db.query(
                    `INSERT INTO shopping_list_items (shopping_list_id, ingredient_id, quantity, unit, estimated_cost, status)
                     VALUES (?,?,?,?,?,?)`,
                    [sl.insertId, item.ingredient_id, item.to_buy, item.unit, item.estimated_cost,
                     isBought ? 'PURCHASED' : 'PENDING']);
            }
        }
        summary.push({ mulai: start, hari: plan.days, slot: (plan.slots || SLOTS).length, mode: plan.mode, status: plan.status,
            biaya: Math.round(result.totalCost), anggaran: budget, belanja: plan.status === 'CANCELLED' ? '-' : `${purchased}/${result.shoppingList.length}` });
    }

    // ── 4. Percobaan lain di halaman Rancang Menu (tidak disimpan) ──────────
    //    Membandingkan mode lain hari ini + satu percobaan anggaran terlalu kecil
    await runSolver(userId, { days: 7, slots: SLOTS, budget: BUDGET.amount, maxRepeat: 3, weights: MODES.hemat }, `${today} 07:05:00`);
    await runSolver(userId, { days: 7, slots: SLOTS, budget: BUDGET.amount, maxRepeat: 3, weights: MODES.praktis }, `${today} 07:10:00`);
    const tooSmall = await runSolver(userId, { days: 7, slots: SLOTS, budget: 100000, maxRepeat: 3, weights: MODES.hemat }, `${addDays(today, -15)} 20:10:00`);

    // ── Ringkasan ────────────────────────────────────────────────────────────
    const count = async (sql) => (await db.query(sql, [userId]))[0][0].n;
    console.log(`\nData dummy untuk ${DEMO_EMAIL} (id ${userId}) selesai dibuat.\n`);
    console.table(summary);
    console.log({
        anggota_keluarga: await count('SELECT COUNT(*) n FROM family_members WHERE user_id=?'),
        preferensi: await count('SELECT COUNT(*) n FROM user_preferences WHERE user_id=?'),
        peralatan: await count('SELECT COUNT(*) n FROM user_equipment WHERE user_id=?'),
        stok_bahan: await count('SELECT COUNT(*) n FROM user_inventory WHERE user_id=?'),
        stok_menipis: await count('SELECT COUNT(*) n FROM user_inventory WHERE user_id=? AND minimum_stock > 0 AND quantity <= minimum_stock'),
        item_menu: await count('SELECT COUNT(*) n FROM meal_plan_items mpi JOIN meal_plans mp ON mp.id = mpi.meal_plan_id WHERE mp.user_id=?'),
        riwayat_optimasi: await count('SELECT COUNT(*) n FROM optimization_runs WHERE user_id=?'),
        percobaan_anggaran_kecil: tooSmall.success ? 'berhasil (tidak terduga)' : 'INFEASIBLE (sesuai harapan)',
    });
    console.log(`\nLogin: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
}

main()
    .then(() => process.exit(0))
    .catch(err => { console.error('Seed gagal:', err.message); process.exit(1); });
