/**
 * UPDATE HARGA BAHAN — perkiraan harga eceran pasar
 * Jalankan: node database/update_prices.js   (dari folder backend)
 *
 * Latar belakang:
 *   Harga lama untuk bahan bersatuan g/ml sekitar 100× terlalu murah
 *   (contoh: Beras Rp0,15/g = Rp150/kg). Akibatnya biaya resep hasil hitungan
 *   solver tidak realistis dan batasan anggaran tidak pernah berpengaruh.
 *
 * Satuan harga di tabel ingredient_prices = Rupiah per 1 satuan bahan
 * (ingredients.unit): per gram, per ml, atau per butir (pcs).
 * Di daftar ini harga ditulis per kg / per liter / per butir agar mudah dicek,
 * lalu dikonversi otomatis ke per g / per ml.
 *
 * PENTING: angka di bawah adalah PERKIRAAN harga eceran (Jabodetabek, 2026),
 * bukan data resmi. Baris yang diubah diberi data_status = 'ESTIMATED'.
 * Sebelum dipakai untuk sidang/laporan, cocokkan dengan sumber resmi,
 * misalnya Panel Harga Badan Pangan Nasional atau PIHPS Bank Indonesia.
 */

const db = require('./connection');

// [nama bahan, harga per kg (g) / per liter (ml) / per butir (pcs)]
const PRICES = [
    // Karbohidrat
    ['Beras', 14000],
    ['Kentang', 18000],
    ['Mie Telur', 30000],
    ['Oat', 50000],
    ['Bihun Beras', 30000],
    ['Ubi Jalar', 14000],
    ['Singkong', 8000],
    // Protein
    ['Ayam', 38000],
    ['Daging Ayam Fillet', 60000],
    ['Telur', 2000],          // per butir
    ['Telur Puyuh', 450],     // per butir
    ['Tahu', 14000],
    ['Tahu Sutera', 25000],
    ['Tempe', 16000],
    ['Ikan Teri', 120000],
    ['Ikan Kembung', 45000],
    ['Ikan Gurame', 55000],
    ['Udang', 90000],
    ['Udang Windu', 140000],
    ['Cumi-cumi', 90000],
    ['Daging Sapi', 135000],
    ['Daging Sapi Has Dalam', 160000],
    // Sayuran
    ['Bayam', 12000],
    ['Kangkung', 10000],
    ['Wortel', 14000],
    ['Tomat', 14000],
    ['Kol/Kubis', 10000],
    ['Daun Bawang', 25000],
    ['Buncis', 14000],
    ['Labu Siam', 8000],
    ['Jagung Manis', 12000],
    ['Tauge', 12000],
    ['Terong Ungu', 12000],
    ['Jamur Tiram', 28000],
    ['Kacang Panjang', 14000],
    ['Brokoli', 35000],
    ['Kembang Kol', 30000],
    // Buah
    ['Pisang', 2000],         // per buah
    ['Alpukat', 30000],
    ['Jeruk Nipis', 1000],    // per buah
    // Bumbu
    ['Bawang Merah', 40000],
    ['Bawang Putih', 38000],
    ['Cabai Merah', 50000],
    ['Cabai Rawit Merah', 60000],
    ['Garam', 10000],
    ['Gula Pasir', 18000],
    ['Jahe', 30000],
    ['Kunyit', 25000],
    ['Ketumbar', 60000],
    ['Serai', 15000],
    ['Lengkuas', 20000],
    ['Daun Salam', 40000],
    ['Daun Jeruk', 60000],
    ['Merica Bubuk', 150000],
    ['Minyak Goreng', 18000],  // per liter
    ['Kecap Manis', 40000],    // per liter
    ['Kecap Asin', 30000],     // per liter
    ['Saus Tiram', 45000],     // per liter
    ['Minyak Wijen', 120000],  // per liter
    // Bahan pelengkap
    ['Santan', 35000],         // per liter
    ['Kacang Tanah', 32000],
];

// Konversi harga per kg/liter menjadi harga per g/ml. Satuan pcs tidak diubah.
function toPricePerUnit(unit, price) {
    return (unit === 'g' || unit === 'ml') ? price / 1000 : price;
}

async function updatePrices() {
    const [ingredients] = await db.query('SELECT id, name, unit FROM ingredients');
    const byName = new Map(ingredients.map(i => [i.name.toLowerCase(), i]));

    let updated = 0;
    const notFound = [];
    for (const [name, price] of PRICES) {
        const ing = byName.get(name.toLowerCase());
        if (!ing) { notFound.push(name); continue; }
        const perUnit = toPricePerUnit(ing.unit, price);
        const [res] = await db.query(
            `UPDATE ingredient_prices
                SET price = ?, data_status = 'ESTIMATED',
                    market_area = 'Perkiraan eceran Jabodetabek', price_date = '2026-12-21'
              WHERE ingredient_id = ?`,
            [perUnit, ing.id]
        );
        if (res.affectedRows === 0) {
            await db.query(
                `INSERT INTO ingredient_prices (ingredient_id, price, data_status, market_area, price_date)
                 VALUES (?, ?, 'ESTIMATED', 'Perkiraan eceran Jabodetabek', '2026-12-21')`,
                [ing.id, perUnit]
            );
        }
        updated++;
    }

    const listed = new Set(PRICES.map(([n]) => n.toLowerCase()));
    const unlisted = ingredients.filter(i => !listed.has(i.name.toLowerCase())).map(i => i.name);

    console.log(`✅ ${updated} harga bahan diperbarui.`);
    if (notFound.length) console.log('⚠️  Tidak ada di database:', notFound.join(', '));
    if (unlisted.length) console.log('⚠️  Bahan tanpa harga di daftar ini (harga lama tetap):', unlisted.join(', '));
}

if (require.main === module) {
    updatePrices()
        .then(() => process.exit(0))
        .catch(err => { console.error('❌', err.message); process.exit(1); });
}

module.exports = { PRICES, toPricePerUnit, updatePrices };
