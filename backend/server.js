require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(cors());
app.use(express.json());

const db = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME,
  port: Number(process.env.DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  connectTimeout: 10000
});

async function createTables() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(100) NOT NULL UNIQUE,
      email VARCHAR(150) NOT NULL UNIQUE,
      password VARCHAR(255) NOT NULL
    )
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS stok_sticker (
      id INT AUTO_INCREMENT PRIMARY KEY,
      number_order INT NOT NULL,
      rfid VARCHAR(255) NOT NULL UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Pastikan kolom pairing RFID Sticker tersedia
const stickerStockColumns = [
  ['status', "VARCHAR(50) NOT NULL DEFAULT 'AVAILABLE'"],
  ['tanggal_keluar', 'DATETIME NULL']
];

for (const [column, definition] of stickerStockColumns) {
  const [exists] = await db.query(`
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'stok_sticker'
      AND COLUMN_NAME = ?
  `, [column]);

  if (!exists.length) {
    await db.query(`
      ALTER TABLE stok_sticker
      ADD COLUMN ${column} ${definition}
    `);
  }
}

  await db.query(`
    CREATE TABLE IF NOT EXISTS rfid_data (
      id INT AUTO_INCREMENT PRIMARY KEY,
      loct_name VARCHAR(100),
      doc_no VARCHAR(150),
      ktgr VARCHAR(100),
      trnp VARCHAR(255),
      tgl VARCHAR(50),
      nopol VARCHAR(50),
      merk VARCHAR(100),
      jenis VARCHAR(100),
      warna VARCHAR(100),
      thn VARCHAR(20),
      ton VARCHAR(50),
      seq VARCHAR(20),
      jml_tag VARCHAR(20),
      loct VARCHAR(20),
      amount VARCHAR(50),
      rfid VARCHAR(100),
      printed_at DATETIME NULL,
      last_synced_at DATETIME NULL
    )
  `);

  const stickerColumns = [
    ['scanned_rfid', 'VARCHAR(255) NULL'],
    ['sticker_status', "VARCHAR(50) NOT NULL DEFAULT 'UNPROCESSED'"],
    ['copied_at', 'DATETIME NULL']
  ];

  for (const [column, definition] of stickerColumns) {
    const [columns] = await db.query(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'rfid_data'
        AND COLUMN_NAME = ?
    `, [column]);

    if (!columns.length) {
      await db.query(`
        ALTER TABLE rfid_data
        ADD COLUMN ${column} ${definition}
      `);
    }
  }

  const [columns] = await db.query(`
    SELECT COLUMN_NAME
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'rfid_data'
      AND COLUMN_NAME = 'last_synced_at'
  `);

  if (!columns.length) {
    await db.query(`
      ALTER TABLE rfid_data
      ADD COLUMN last_synced_at DATETIME NULL
    `);
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS stok_xerafy (
      id INT PRIMARY KEY,
      jumlah_stok INT NOT NULL DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  await db.query(`
    INSERT IGNORE INTO stok_xerafy (id, jumlah_stok)
    VALUES (1, 0)
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS stok_xerafy_tag (
      id INT AUTO_INCREMENT PRIMARY KEY,
      number_order INT NOT NULL,
      rfid VARCHAR(255) NULL UNIQUE,
      scanned_at DATETIME NULL,
      status VARCHAR(50) NOT NULL DEFAULT 'AVAILABLE',
      final_rfid VARCHAR(255) NULL,
      nopol VARCHAR(50) NULL,
      doc_no VARCHAR(150) NULL,
      tanggal_keluar DATETIME NULL
    )
  `);

  await db.query(`
  CREATE TABLE IF NOT EXISTS rfid_tag_pairings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    vehicle_id INT NOT NULL,
    stock_tag_id INT NOT NULL,
    rfid VARCHAR(255) NOT NULL,
    paired_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    copied_at DATETIME NULL,
    UNIQUE KEY unique_stock_tag (stock_tag_id),
    UNIQUE KEY unique_vehicle_rfid (vehicle_id, rfid),
    INDEX idx_vehicle (vehicle_id)
  )
`);

const [pairingColumns] = await db.query(`
  SELECT COLUMN_NAME
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'rfid_tag_pairings'
    AND COLUMN_NAME = 'printed_at'
`);

if (!pairingColumns.length) {
  await db.query(`
    ALTER TABLE rfid_tag_pairings
    ADD COLUMN printed_at DATETIME NULL
  `);
}

  await db.query(`
  ALTER TABLE stok_xerafy_tag
  MODIFY COLUMN rfid VARCHAR(255) NULL
`);

  const xerafyColumns = [
    ['final_rfid', 'VARCHAR(255) NULL'],
    ['nopol', 'VARCHAR(50) NULL'],
    ['doc_no', 'VARCHAR(150) NULL'],
    ['tanggal_keluar', 'DATETIME NULL']
  ];

  for (const [column, definition] of xerafyColumns) {
    const [columns] = await db.query(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'stok_xerafy_tag'
        AND COLUMN_NAME = ?
    `, [column]);

    if (!columns.length) {
      await db.query(`
        ALTER TABLE stok_xerafy_tag
        ADD COLUMN ${column} ${definition}
      `);
    }
  }

  console.log('Tabel MySQL berhasil diperiksa/dibuat');
}

app.get('/', (req, res) => {
  res.json({ message: 'Backend RFID Database berhasil berjalan' });
});

app.post('/api/register', async (req, res) => {
  try {
    const { username, email, password } = req.body;

    if (!username || !email || !password) {
      return res.status(400).json({ message: 'Semua field wajib diisi' });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: 'Password minimal 6 karakter' });
    }

    const [existing] = await db.query(
      'SELECT id FROM users WHERE username = ? OR email = ?',
      [username, email]
    );

    if (existing.length) {
      return res.status(400).json({
        message: 'Username atau email sudah digunakan'
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await db.query(
      'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
      [username, email, hashedPassword]
    );

    res.status(201).json({ message: 'Registrasi berhasil' });
  } catch (error) {
    console.error('ERROR REGISTER:', error);
    res.status(500).json({
      message: 'Terjadi kesalahan pada server',
      error: error.message
    });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { identifier, password } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({
        message: 'Username/email dan password wajib diisi'
      });
    }

    const [users] = await db.query(
      'SELECT * FROM users WHERE username = ? OR email = ?',
      [identifier, identifier]
    );

    if (!users.length) {
      return res.status(401).json({
        message: 'Username/email atau password salah'
      });
    }

    const user = users[0];
    const match = await bcrypt.compare(password, user.password);

    if (!match) {
      return res.status(401).json({
        message: 'Username/email atau password salah'
      });
    }

    res.json({
      message: 'Login berhasil',
      user: {
        id: user.id,
        username: user.username,
        email: user.email
      }
    });
  } catch (error) {
    console.error('ERROR LOGIN:', error);
    res.status(500).json({
      message: 'Terjadi kesalahan pada server',
      error: error.message
    });
  }
});

app.post('/api/change-password', async (req, res) => {
  try {
    const { username, oldPassword, newPassword } = req.body;

    if (!username || !oldPassword || !newPassword) {
      return res.status(400).json({ message: 'Semua field wajib diisi' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        message: 'Password baru minimal 6 karakter'
      });
    }

    const [users] = await db.query(
      'SELECT * FROM users WHERE username = ? LIMIT 1',
      [username]
    );

    if (!users.length) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }

    const valid = await bcrypt.compare(oldPassword, users[0].password);

    if (!valid) {
      return res.status(401).json({ message: 'Password lama salah' });
    }

    const hashed = await bcrypt.hash(newPassword, 10);

    await db.query(
      'UPDATE users SET password = ? WHERE username = ?',
      [hashed, username]
    );

    res.json({ message: 'Password berhasil diubah' });
  } catch (error) {
    console.error('ERROR CHANGE PASSWORD:', error);
    res.status(500).json({
      message: 'Gagal mengubah password',
      error: error.message
    });
  }
});


app.post('/api/rfid/mark-printed', async (req, res) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || !ids.length) {
      return res.status(400).json({
        message: 'Tidak ada RFID yang dipilih'
      });
    }

    const validIds = [...new Set(
      ids.map(Number).filter(id =>
        Number.isInteger(id) && id > 0
      )
    )];

    if (!validIds.length) {
      return res.status(400).json({
        message: 'ID RFID Sticker tidak valid'
      });
    }

    const placeholders = validIds.map(() => '?').join(',');

    const [result] = await db.query(`
      UPDATE rfid_data
      SET printed_at = COALESCE(printed_at, NOW())
      WHERE id IN (${placeholders})
        AND UPPER(TRIM(ktgr)) = 'RFID STICKER'
    `, validIds);

    res.json({
      message: 'RFID Sticker berhasil ditandai sebagai Printed',
      updated: result.affectedRows
    });

  } catch (error) {
    console.error('ERROR MARK STICKER PRINTED:', error);

    res.status(500).json({
      message: 'Gagal memperbarui status Printed',
      error: error.message
    });
  }
});

async function syncRFIDData() {
  const apiUrl = process.env.RFID_API_URL;

  if (!apiUrl) {
    throw new Error('URL API RFID belum dikonfigurasi');
  }

  let response;

  try {
    response = await fetch(apiUrl, {
  signal: AbortSignal.timeout(30000)
});
  } catch (error) {
    throw new Error(
      error.name === 'TimeoutError' || error.name === 'AbortError'
        ? 'API RFID tidak merespons dalam 10 detik'
        : `API RFID tidak dapat dijangkau: ${error.cause?.code || error.message}`
    );
  }

  if (!response.ok) {
    throw new Error(`API RFID mengembalikan status ${response.status}`);
  }

  const apiData = await response.json();

  if (!Array.isArray(apiData)) {
    throw new Error('Format response API RFID bukan array');
  }

  let jumlahMasuk = 0;
  let jumlahUpdate = 0;

  for (const item of apiData) {
    const isXerafy = item.ktgr === 'Xerafy - Baru';
const isSticker = String(item.ktgr || '').trim().toUpperCase() === 'RFID STICKER';
const lookupByDocument = isXerafy || isSticker;

    const [existing] = await db.query(
  lookupByDocument
    ? `
      SELECT *
      FROM rfid_data
      WHERE doc_no = ? AND seq = ?
      ORDER BY id ASC
      LIMIT 1
    `
    : `
      SELECT *
      FROM rfid_data
      WHERE doc_no = ? AND seq = ? AND rfid = ?
      LIMIT 1
    `,
  lookupByDocument
    ? [item.doc_no, item.seq]
    : [item.doc_no, item.seq, item.rfid]
);

    if (existing.length) {
      const old = existing[0];

      const changed =
        old.loct_name !== item.loct_name ||
        old.ktgr !== item.ktgr ||
        old.trnp !== item.trnp ||
        old.tgl !== item.tgl ||
        old.nopol !== item.nopol ||
        old.merk !== item.merk ||
        old.jenis !== item.jenis ||
        old.warna !== item.warna ||
        old.thn !== item.thn ||
        old.ton !== item.ton ||
        old.jml_tag !== item.jml_tag ||
        old.loct !== item.loct ||
        old.amount !== item.amount;

      if (changed) {
        await db.query(`
          UPDATE rfid_data
          SET loct_name = ?, ktgr = ?, trnp = ?, tgl = ?,
              nopol = ?, merk = ?, jenis = ?, warna = ?,
              thn = ?, ton = ?, jml_tag = ?, loct = ?,
              amount = ?, last_synced_at = NOW()
          WHERE id = ?
        `, [
          item.loct_name, item.ktgr, item.trnp, item.tgl,
          item.nopol, item.merk, item.jenis, item.warna,
          item.thn, item.ton, item.jml_tag, item.loct,
          item.amount, old.id
        ]);

        jumlahUpdate++;
      }

      continue;
    }

    await db.query(`
      INSERT INTO rfid_data (
        loct_name, doc_no, ktgr, trnp, tgl, nopol, merk,
        jenis, warna, thn, ton, seq, jml_tag, loct,
        amount, rfid, last_synced_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
    `, [
      item.loct_name, item.doc_no, item.ktgr, item.trnp,
      item.tgl, item.nopol, item.merk, item.jenis,
      item.warna, item.thn, item.ton, item.seq,
      item.jml_tag, item.loct, item.amount, item.rfid
    ]);

    jumlahMasuk++;
  }

  return {
    jumlah_api: apiData.length,
    jumlah_masuk: jumlahMasuk,
    jumlah_update: jumlahUpdate
  };
}


async function getRFIDDataWithStatus() {
  const apiUrl = process.env.RFID_API_URL;

  if (!apiUrl) {
    throw new Error('URL API RFID belum dikonfigurasi');
  }

  const response = await fetch(apiUrl, {
    signal: AbortSignal.timeout(30000)
  });

  if (!response.ok) {
    throw new Error(`API RFID mengembalikan status ${response.status}`);
  }

  const companyData = await response.json();

  if (!Array.isArray(companyData)) {
    throw new Error('Format response API RFID bukan array');
  }

  // Ambil status lokal untuk dicocokkan dengan data perusahaan
  const [localRows] = await db.query(`
    SELECT
      id, doc_no, seq, rfid, scanned_rfid, sticker_status
    FROM rfid_data
  `);

  const [statusRows] = await db.query(`
    SELECT doc_no, rfid, status
    FROM rfid_status
  `);

  const localMap = new Map(
    localRows.map(row => [
      `${row.doc_no}|${row.seq}`,
      row
    ])
  );

  const processStatusMap = new Map(
    statusRows.map(row => [
      `${row.doc_no}|${row.rfid}`,
      row.status
    ])
  );

  return companyData.map(item => {
    const local = localMap.get(`${item.doc_no}|${item.seq}`);

    const isSticker =
      String(item.ktgr || '').trim().toUpperCase() === 'RFID STICKER';

    const stickerStatus = local?.sticker_status || 'UNPROCESSED';

    return {
      ...item,

      // Status proses RFID umum
      process_status:
        processStatusMap.get(`${item.doc_no}|${item.rfid}`) || 'UNPAIRED',

      // Status proses RFID Sticker
      ...(isSticker ? {
        id: local?.id ?? null,
        scanned_rfid: local?.scanned_rfid || null,
        sticker_status: stickerStatus,

        // RFID hasil pairing berasal dari proses lokal
        rfid:
          ['PROCESSED', 'COMPLETE'].includes(stickerStatus) &&
          local?.rfid
            ? local.rfid
            : item.rfid
      } : {})
    };
  });
}


app.get('/api/rfid', async (req, res) => {
  try {
    try {
      await syncRFIDData();
    } catch (error) {
      console.warn('AUTO SYNC RFID GAGAL:', error.message);
    }

    const [data] = await db.query(
      'SELECT * FROM rfid_data ORDER BY id DESC'
    );

    res.json(data);
  } catch (error) {
    console.error('ERROR GET RFID:', error);
    res.status(500).json({
      message: 'Gagal mengambil data RFID',
      error: error.message
    });
  }
});

app.post('/api/rfid', async (req, res) => {
  try {
    const {
      loct_name, doc_no, ktgr, trnp, tgl, nopol, merk,
      jenis, warna, thn, ton, seq, jml_tag, loct, amount, rfid
    } = req.body;

    const [result] = await db.query(`
      INSERT INTO rfid_data (
        loct_name, doc_no, ktgr, trnp, tgl, nopol, merk,
        jenis, warna, thn, ton, seq, jml_tag, loct,
        amount, rfid, last_synced_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
    `, [
      loct_name, doc_no, ktgr, trnp, tgl, nopol, merk,
      jenis, warna, thn, ton, seq, jml_tag, loct, amount, rfid
    ]);

    res.status(201).json({
      message: 'Data RFID berhasil ditambahkan',
      id: result.insertId
    });
  } catch (error) {
    console.error('ERROR POST RFID:', error);
    res.status(500).json({
      message: 'Gagal menambahkan data RFID',
      error: error.message
    });
  }
});

app.post('/api/rfid/sync', async (req, res) => {
  try {
    const result = await syncRFIDData();

    res.json({
      message: 'Data RFID berhasil disinkronkan',
      ...result
    });
  } catch (error) {
    console.error('ERROR SYNC RFID:', error);

    res.status(502).json({
      message: 'Gagal melakukan sinkronisasi RFID',
      error: error.message
    });
  }
});

app.get('/api/rfid-status', async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT * FROM rfid_status ORDER BY id DESC'
    );

    res.json(rows);
  } catch (error) {
    console.error('ERROR GET RFID STATUS:', error);
    res.status(500).json({
      message: 'Gagal mengambil status RFID',
      error: error.message
    });
  }
});

app.post('/api/rfid-status', async (req, res) => {
  try {
    const { doc_no, rfid, status } = req.body;

    if (!doc_no || !rfid || !status) {
      return res.status(400).json({
        message: 'doc_no, rfid, dan status wajib diisi'
      });
    }

    const [existing] = await db.query(`
      SELECT id FROM rfid_status
      WHERE doc_no = ? AND rfid = ?
      LIMIT 1
    `, [doc_no, rfid]);

    if (existing.length) {
      await db.query(
        'UPDATE rfid_status SET status = ? WHERE id = ?',
        [status, existing[0].id]
      );
    } else {
      await db.query(`
        INSERT INTO rfid_status (doc_no, rfid, status)
        VALUES (?, ?, ?)
      `, [doc_no, rfid, status]);
    }

    res.json({ message: 'Status RFID berhasil diperbarui' });
  } catch (error) {
    console.error('ERROR RFID STATUS:', error);
    res.status(500).json({
      message: 'Gagal memperbarui status RFID',
      error: error.message
    });
  }
});

app.post('/api/rfid/pair', async (req, res) => {
  const connection = await db.getConnection();

  try {
    const { doc_no, vehicle_id, xerafy_rfid, rfid } = req.body;
    const vehicleId = Number(vehicle_id);
    const scannedRFID = String(xerafy_rfid || rfid || '').trim();

    if (!doc_no || !Number.isInteger(vehicleId) || vehicleId <= 0 || !scannedRFID) {
      return res.status(400).json({
        message: 'ID kendaraan, doc_no, dan RFID wajib diisi'
      });
    }

    await connection.beginTransaction();

    const [vehicles] = await connection.query(`
      SELECT *
      FROM rfid_data
      WHERE id = ? AND doc_no = ?
      LIMIT 1
      FOR UPDATE
    `, [vehicleId, doc_no]);

    if (!vehicles.length) {
      await connection.rollback();
      return res.status(404).json({
        message: 'Data kendaraan tidak ditemukan'
      });
    }

    const vehicle = vehicles[0];

    const [tags] = await connection.query(`
      SELECT *
      FROM stok_xerafy_tag
      WHERE rfid = ?
      LIMIT 1
      FOR UPDATE
    `, [scannedRFID]);

    if (!tags.length || tags[0].status !== 'AVAILABLE') {
      await connection.rollback();
      return res.status(409).json({
        message: 'RFID tidak ditemukan atau sudah digunakan'
      });
    }

    const tag = tags[0];

    await connection.query(`
      INSERT INTO rfid_tag_pairings
        (vehicle_id, stock_tag_id, rfid)
      VALUES (?, ?, ?)
    `, [vehicle.id, tag.id, scannedRFID]);

    await connection.query(`
      UPDATE stok_xerafy_tag
      SET status = 'USED',
          final_rfid = ?,
          nopol = ?,
          doc_no = ?,
          tanggal_keluar = NOW()
      WHERE id = ?
    `, [scannedRFID, vehicle.nopol, doc_no, tag.id]);

    await connection.query(`
      UPDATE stok_xerafy
      SET jumlah_stok = GREATEST(jumlah_stok - 1, 0)
      WHERE id = 1
    `);

    await connection.commit();

    res.json({
      message: 'RFID berhasil dipasangkan',
      data: {
        vehicle_id: vehicle.id,
        doc_no,
        rfid: scannedRFID,
        number_order: tag.number_order,
        status: 'USED'
      }
    });

  } catch (error) {
    try {
      await connection.rollback();
    } catch {}

    console.error('ERROR PAIR RFID:', error);

    res.status(500).json({
      message: 'Gagal melakukan pairing RFID',
      error: error.message
    });
  } finally {
    connection.release();
  }
});


app.get('/api/rfid-with-status', async (req, res) => {
  try {
    const rows = await getRFIDDataWithStatus();
    res.json(rows);

  } catch (error) {
    console.error('ERROR RFID WITH STATUS:', error);

    res.status(502).json({
      message: 'Gagal mengambil data RFID dari API perusahaan',
      error: error.message
    });
  }
});


app.get('/api/xerafy-request', async (req, res) => {
  try {
    try {
      await syncRFIDData();
    } catch (error) {
      console.warn(
        'AUTO SYNC XERAFY REQUEST GAGAL:',
        error.message
      );
    }

    const [rows] = await db.query(`
      SELECT *
      FROM rfid_data
      WHERE ktgr = 'Xerafy - Baru'
      ORDER BY id ASC
    `);

    const [pairings] = await db.query(`
      SELECT
        p.id,
        p.vehicle_id,
        p.rfid,
        p.paired_at,
        p.printed_at,
        p.copied_at,
        t.number_order
      FROM rfid_tag_pairings p
      JOIN stok_xerafy_tag t
        ON t.id = p.stock_tag_id
      ORDER BY t.number_order ASC
    `);

    const pairingMap = {};

    for (const item of pairings) {
      if (!pairingMap[item.vehicle_id]) {
        pairingMap[item.vehicle_id] = {
          paired_rfids: [],
          paired_count: 0,
          printed_count: 0,
          copied_count: 0,
          number_order: null
        };
      }

      const group = pairingMap[item.vehicle_id];

      group.paired_rfids.push({
        id: item.id,
        rfid: item.rfid,
        number_order: item.number_order,
        printed: item.printed_at !== null,
        printed_at: item.printed_at,
        copied: item.copied_at !== null,
        copied_at: item.copied_at
      });

      group.paired_count++;

      if (item.printed_at !== null) {
        group.printed_count++;
      }

      if (item.copied_at !== null) {
        group.copied_count++;
      }

      if (
        group.number_order === null ||
        Number(item.number_order) < Number(group.number_order)
      ) {
        group.number_order = item.number_order;
      }
    }

    const result = rows.map(row => {
      const paired = pairingMap[row.id] || {
        paired_rfids: [],
        paired_count: 0,
        printed_count: 0,
        copied_count: 0,
        number_order: null
      };

      return {
        ...row,
        ...paired
      };
    });

    res.json(result);

  } catch (error) {
    console.error('ERROR XERAFY REQUEST:', error);

    res.status(500).json({
      message: 'Gagal mengambil data Xerafy',
      error: error.message
    });
  }
});

app.post('/api/rfid/verify', async (req, res) => {
  try {
    const { vehicle_id, rfid } = req.body;

    if (!vehicle_id || !rfid) {
      return res.status(400).json({
        message: 'ID kendaraan dan RFID wajib diisi'
      });
    }

    const [result] = await db.query(`
      UPDATE rfid_tag_pairings
      SET copied_at = COALESCE(copied_at, NOW())
      WHERE vehicle_id = ? AND rfid = ?
    `, [vehicle_id, rfid]);

    if (!result.affectedRows) {
      return res.status(404).json({
        message: 'Data pairing RFID tidak ditemukan'
      });
    }

    res.json({ message: 'RFID berhasil diverifikasi' });
  } catch (error) {
    console.error('ERROR VERIFY RFID:', error);
    res.status(500).json({
      message: 'Gagal memverifikasi RFID',
      error: error.message
    });
  }
});

app.get('/api/sticker-request', async (req, res) => {
  try {
    try {
      await syncRFIDData();
    } catch (error) {
      console.warn('AUTO SYNC STICKER REQUEST GAGAL:', error.message);
    }

    const [rows] = await db.query(`
      SELECT * FROM rfid_data
      WHERE UPPER(ktgr) = 'RFID STICKER'
      ORDER BY id ASC
    `);

    res.json(rows);
  } catch (error) {
    console.error('ERROR STICKER REQUEST:', error);
    res.status(500).json({
      message: 'Gagal mengambil data RFID Sticker',
      error: error.message
    });
  }
});

// Detail RFID Sticker untuk akses melalui QR Code
app.get('/api/sticker/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: 'ID stiker tidak valid'
      });
    }

    const [rows] = await db.query(`
      SELECT
        id,
        loct_name,
        doc_no,
        ktgr,
        trnp,
        tgl,
        nopol,
        merk,
        jenis,
        warna,
        thn,
        ton,
        seq,
        jml_tag,
        loct,
        amount
      FROM rfid_data
      WHERE id = ?
        AND UPPER(ktgr) = 'RFID STICKER'
      LIMIT 1
    `, [id]);

    if (!rows.length) {
      return res.status(404).json({
        message: 'Data stiker tidak ditemukan'
      });
    }

    res.json(rows[0]);

  } catch (error) {
    console.error('ERROR DETAIL STICKER:', error);

    res.status(500).json({
      message: 'Gagal mengambil detail stiker'
    });
  }
});

app.post('/api/sticker/scan', async (req, res) => {
  try {
    const { id, rfid } = req.body;

    if (!id || !rfid) {
      return res.status(400).json({ message: 'ID dan RFID wajib diisi' });
    }

    const [rows] = await db.query(`
      SELECT * FROM rfid_data
      WHERE id = ? AND UPPER(ktgr) = 'RFID STICKER'
      LIMIT 1
    `, [id]);

    if (!rows.length) {
      return res.status(404).json({
        message: 'Data RFID Sticker tidak ditemukan'
      });
    }

    const [duplicate] = await db.query(`
      SELECT id
FROM rfid_data
WHERE rfid = ?
AND id <> ?
AND (
  UPPER(TRIM(ktgr)) <> 'RFID STICKER'
  OR sticker_status IN ('PROCESSED', 'COMPLETE')
)
LIMIT 1
    `, [rfid, id]);

    if (duplicate.length) {
      return res.status(409).json({
        message: 'RFID sudah digunakan pada kendaraan lain'
      });
    }

    await db.query(`
      UPDATE rfid_data
      SET scanned_rfid = ?, sticker_status = 'SCANNED'
      WHERE id = ?
    `, [rfid, id]);

    res.json({
      message: 'RFID berhasil discan',
      data: { id, scanned_rfid: rfid, status: 'SCANNED' }
    });
  } catch (error) {
    console.error('ERROR STICKER SCAN:', error);
    res.status(500).json({
      message: 'Gagal melakukan scan RFID',
      error: error.message
    });
  }
});


app.post('/api/sticker/submit', async (req, res) => {
  const connection = await db.getConnection();

  try {
    const { id } = req.body;

    if (!id) {
      return res.status(400).json({
        message: 'ID wajib diisi'
      });
    }

    await connection.beginTransaction();

    const [rows] = await connection.query(`
      SELECT *
      FROM rfid_data
      WHERE id = ?
        AND UPPER(ktgr) = 'RFID STICKER'
      LIMIT 1
      FOR UPDATE
    `, [id]);

    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({
        message: 'Data RFID Sticker tidak ditemukan'
      });
    }

    const data = rows[0];

    if (!data.scanned_rfid) {
      await connection.rollback();
      return res.status(400).json({
        message: 'RFID belum discan'
      });
    }

    const [duplicate] = await connection.query(`
      SELECT id
      FROM rfid_data
      WHERE rfid = ? AND id <> ?
      LIMIT 1
    `, [data.scanned_rfid, id]);

    if (duplicate.length) {
      await connection.rollback();
      return res.status(409).json({
        message: 'RFID sudah digunakan pada kendaraan lain'
      });
    }

    const [stickers] = await connection.query(`
      SELECT id, status
      FROM stok_sticker
      WHERE UPPER(rfid) = UPPER(?)
      LIMIT 1
      FOR UPDATE
    `, [data.scanned_rfid]);

    if (!stickers.length) {
      await connection.rollback();
      return res.status(404).json({
        message: 'RFID Sticker tidak ditemukan di stok'
      });
    }

    if (stickers[0].status === 'USED') {
      await connection.rollback();
      return res.status(409).json({
        message: 'RFID Sticker sudah digunakan'
      });
    }

    await connection.query(`
      UPDATE rfid_data
      SET rfid = scanned_rfid,
          sticker_status = 'PROCESSED'
      WHERE id = ?
    `, [id]);

    await connection.query(`
      UPDATE stok_sticker
      SET status = 'USED',
          tanggal_keluar = NOW()
      WHERE id = ?
    `, [stickers[0].id]);

    await connection.commit();

    res.json({
      message: 'RFID Sticker berhasil dipasangkan',
      data: {
        id,
        rfid: data.scanned_rfid,
        status: 'USED',
        tanggal_keluar: new Date()
      }
    });

  } catch (error) {
    try {
      await connection.rollback();
    } catch {}

    console.error('ERROR STICKER SUBMIT:', error);

    res.status(500).json({
      message: 'Gagal melakukan pairing RFID Sticker',
      error: error.message
    });
  } finally {
    connection.release();
  }
});


app.get('/api/stok-xerafy', async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT * FROM stok_xerafy WHERE id = 1'
    );

    res.json(rows[0] || { id: 1, jumlah_stok: 0 });
  } catch (error) {
    console.error('ERROR GET STOK XERAFY:', error);
    res.status(500).json({
      message: 'Gagal mengambil stok Xerafy',
      error: error.message
    });
  }
});


app.put('/api/stok-xerafy', async (req, res) => {
  let connection;

  try {
    const { action } = req.body;
    const amount = Number(req.body.amount);

    if (
      !['add', 'subtract', 'set'].includes(action) ||
      !Number.isInteger(amount) ||
      amount < 0 ||
      (action !== 'set' && amount === 0)
    ) {
      return res.status(400).json({
        message: 'Aksi atau jumlah stok tidak valid.'
      });
    }

    connection = await db.getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.query(`
      SELECT jumlah_stok
      FROM stok_xerafy
      WHERE id = 1
      FOR UPDATE
    `);

    if (!rows.length) {
      await connection.rollback();

      return res.status(404).json({
        message: 'Data stok Xerafy tidak ditemukan.'
      });
    }

    const current = Number(rows[0].jumlah_stok) || 0;

    let next = current;

    if (action === 'add') next = current + amount;
    if (action === 'subtract') next = current - amount;
    if (action === 'set') next = amount;

    if (next < 0) {
      await connection.rollback();

      return res.status(400).json({
        message: 'Stok tidak mencukupi untuk dikurangi.'
      });
    }

    await connection.query(`
      UPDATE stok_xerafy
      SET jumlah_stok = ?
      WHERE id = 1
    `, [next]);

    await connection.commit();

    res.json({
      message: 'Stok berhasil diperbarui.',
      jumlah_stok: next
    });

  } catch (error) {
    try {
      await connection?.rollback();
    } catch {}

    console.error('ERROR UPDATE STOK XERAFY:', error);

    res.status(500).json({
      message: 'Gagal memperbarui stok Xerafy.',
      error: error.message
    });
  } finally {
    connection?.release();
  }
});



app.get('/api/stok-sticker', async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT id, number_order, rfid, created_at,
             status, tanggal_keluar
      FROM stok_sticker
      ORDER BY number_order ASC
    `);

    const available = rows.filter(
      item => item.status === 'AVAILABLE'
    ).length;

    res.json({
      data: rows,
      jumlah_stok: available,
      updated_at: rows.at(-1)?.created_at || null
    });
  } catch (error) {
    console.error('ERROR GET STOK STICKER:', error);

    res.status(500).json({
      message: 'Gagal mengambil stok RFID Sticker',
      error: error.message
    });
  }
});


app.post('/api/stok-sticker', async (req, res) => {
  try {
    const { data } = req.body;

    if (!Array.isArray(data) || !data.length) {
      return res.status(400).json({ message: 'Tidak ada data Sticker' });
    }

    const numbers = data.map(x => Number(x.number_order));

    if (
      numbers.some(x => !Number.isInteger(x) || x <= 0) ||
      new Set(numbers).size !== numbers.length
    ) {
      return res.status(400).json({
        message: 'Nomor urut tidak valid atau ada yang sama'
      });
    }

    const marks = numbers.map(() => '?').join(',');

    const [used] = await db.query(`
      SELECT number_order FROM stok_sticker
      WHERE number_order IN (${marks})
    `, numbers);

    if (used.length) {
      return res.status(400).json({
        message: `Nomor urut ${used[0].number_order} sudah digunakan`
      });
    }

    for (const item of data) {
      await db.query(`
        INSERT INTO stok_sticker (number_order, rfid)
        VALUES (?, ?)
      `, [Number(item.number_order), isSticker ? null : item.rfid]);
    }

    res.json({
      message: `${data.length} RFID Sticker berhasil ditambahkan`
    });
  } catch (error) {
    console.error('ERROR SAVE STOK STICKER:', error);
    res.status(500).json({
      message: 'Gagal menyimpan Stok Sticker',
      error: error.message
    });
  }
});

app.put('/api/stok-sticker/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const number = Number(req.body.number_order);

    if (!Number.isInteger(number) || number <= 0) {
      return res.status(400).json({
        message: 'Nomor urut harus berupa angka positif'
      });
    }

    const [check] = await db.query(`
      SELECT id FROM stok_sticker
      WHERE number_order = ? AND id <> ?
    `, [number, id]);

    if (check.length) {
      return res.status(400).json({
        message: `Nomor urut ${number} sudah digunakan`
      });
    }

    const [result] = await db.query(`
      UPDATE stok_sticker
      SET number_order = ?
      WHERE id = ?
    `, [number, id]);


  //tanggal keluar
  const stickerStockColumns = [
    ['status', "VARCHAR(50) NOT NULL DEFAULT 'AVAILABLE'"],
    ['tanggal_keluar', 'DATETIME NULL']
  ];

  for (const [column, definition] of stickerStockColumns) {
    const [exists] = await db.query(`
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = 'stok_sticker'
        AND COLUMN_NAME = ?
    `, [column]);

    if (!exists.length) {
      await db.query(`
        ALTER TABLE stok_sticker
        ADD COLUMN ${column} ${definition}
      `);
    }
  }


    if (!result.affectedRows) {
      return res.status(404).json({
        message: 'Data Sticker tidak ditemukan'
      });
    }

    res.json({ message: 'Nomor urut berhasil diperbarui' });
  } catch (error) {
    console.error('ERROR UPDATE NOMOR STICKER:', error);
    res.status(500).json({
      message: 'Gagal memperbarui nomor urut'
    });
  }
});

app.get('/api/scan-xerafy', async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT id, number_order, rfid, scanned_at, status,
             final_rfid, nopol, doc_no, tanggal_keluar
      FROM stok_xerafy_tag
      WHERE scanned_at IS NOT NULL
      ORDER BY number_order ASC
    `);

    res.json(rows);
  } catch (error) {
    console.error('ERROR GET SCAN XERAFY:', error);
    res.status(500).json({
      message: 'Gagal mengambil data scan Xerafy',
      error: error.message
    });
  }
});



app.post('/api/scan-xerafy', async (req, res) => {
  try {
    const rawRFID = req.body.rfid;

    // RFID kosong disimpan sebagai NULL.
    const rfid =
      rawRFID == null || String(rawRFID).trim() === ''
        ? null
        : String(rawRFID).trim();

    // Cek duplikat hanya jika EPC memiliki nilai.
    if (rfid !== null) {
      const [existing] = await db.query(
        'SELECT id FROM stok_xerafy_tag WHERE rfid = ?',
        [rfid]
      );

      if (existing.length) {
        return res.status(409).json({
          message: 'RFID sudah pernah discan',
          id: existing[0].id
        });
      }
    }

    const [last] = await db.query(`
      SELECT number_order
      FROM stok_xerafy_tag
      ORDER BY number_order DESC
      LIMIT 1
    `);

    const numberOrder = last.length
      ? Number(last[0].number_order) + 1
      : 1;

    const [insert] = await db.query(`
      INSERT INTO stok_xerafy_tag
        (number_order, rfid, scanned_at, status)
      VALUES (?, ?, NOW(), 'AVAILABLE')
    `, [numberOrder, rfid]);

    await db.query(`
      UPDATE stok_xerafy
      SET jumlah_stok = jumlah_stok + 1
      WHERE id = 1
    `);

    res.json({
      message: 'Hasil scan berhasil disimpan',
      id: insert.insertId,
      number_order: numberOrder,
      rfid
    });

  } catch (error) {
    console.error('ERROR SCAN XERAFY:', error);

    res.status(500).json({
      message: 'Gagal menyimpan hasil scan Xerafy',
      error: error.message
    });
  }
});

// Validasi EPC tujuan sebelum WRITE ke tag fisik
app.post('/api/scan-xerafy/validate-rfid', async (req, res) => {
  try {
    const id = Number(req.body.id);
    const rfid = String(req.body.rfid || '')
      .trim()
      .toUpperCase();

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        message: 'ID Xerafy tidak valid'
      });
    }

    if (!/^(?:[0-9A-F]{4}){1,31}$/.test(rfid)) {
      return res.status(400).json({
        message: 'Format EPC tidak valid'
      });
    }

    // Pastikan data yang dipilih masih tersedia
    const [rows] = await db.query(
      `SELECT id, status
       FROM stok_xerafy_tag
       WHERE id = ?
       LIMIT 1`,
      [id]
    );

    if (!rows.length) {
      return res.status(404).json({
        message: 'Data Xerafy tidak ditemukan'
      });
    }

    if (rows[0].status !== 'AVAILABLE') {
      return res.status(409).json({
        message: 'Xerafy yang sudah digunakan tidak dapat diubah'
      });
    }

    // Cek apakah EPC tujuan sudah dipakai oleh data lain
    const [duplicate] = await db.query(
      `SELECT id
       FROM stok_xerafy_tag
       WHERE UPPER(rfid) = ?
         AND id <> ?
       LIMIT 1`,
      [rfid, id]
    );

    if (duplicate.length) {
      return res.status(409).json({
        message: 'EPC baru sudah digunakan oleh tag lain'
      });
    }

    return res.json({
      valid: true,
      id,
      rfid
    });

  } catch (error) {
    console.error('[XERAFY] Validasi EPC gagal:', error);

    return res.status(500).json({
      message: 'Gagal memvalidasi EPC',
      error: error.message
    });
  }
});

app.put('/api/scan-xerafy/:id/rfid', async (req, res) => {
  let connection;

  try {
    connection = await db.getConnection();

    const id = Number(req.params.id);
    const rfid = String(req.body.rfid || '').trim().toUpperCase();

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'ID Xerafy tidak valid' });
    }

    if (!/^(?:[0-9A-F]{4}){1,31}$/.test(rfid)) {
      return res.status(400).json({ message: 'Format EPC tidak valid' });
    }

    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT id, status FROM stok_xerafy_tag
       WHERE id = ? LIMIT 1 FOR UPDATE`,
      [id]
    );

    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({ message: 'Data Xerafy tidak ditemukan' });
    }

    if (rows[0].status !== 'AVAILABLE') {
      await connection.rollback();
      return res.status(409).json({
        message: 'Xerafy yang sudah digunakan tidak dapat diubah'
      });
    }

    const [duplicate] = await connection.query(
      `SELECT id FROM stok_xerafy_tag
       WHERE UPPER(rfid) = ? AND id <> ? LIMIT 1`,
      [rfid, id]
    );

    if (duplicate.length) {
      await connection.rollback();
      return res.status(409).json({
        message: 'EPC baru sudah digunakan oleh tag lain'
      });
    }

    await connection.query(
      'UPDATE stok_xerafy_tag SET rfid = ? WHERE id = ?',
      [rfid, id]
    );

    await connection.commit();

    res.json({
      message: 'EPC Xerafy berhasil diperbarui',
      data: { id, rfid }
    });

  } catch (error) {
    try {
      await connection?.rollback();
    } catch {}

    console.error('ERROR UPDATE EPC XERAFY:', error);

    res.status(500).json({
      message: 'Gagal memperbarui EPC Xerafy',
      error: error.message
    });

  } finally {
    connection?.release();
  }
});

app.delete('/api/scan-xerafy/:id', async (req, res) => {
  const connection = await db.getConnection();

  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ message: 'ID scan tidak valid' });
    }

    await connection.beginTransaction();

    const [rows] = await connection.query(`
      SELECT id, status FROM stok_xerafy_tag
      WHERE id = ? LIMIT 1 FOR UPDATE
    `, [id]);

    if (!rows.length) {
      await connection.rollback();
      return res.status(404).json({
        message: 'Data scan Xerafy tidak ditemukan'
      });
    }

    if (rows[0].status !== 'AVAILABLE') {
      await connection.rollback();
      return res.status(409).json({
        message: 'Xerafy yang sudah digunakan tidak dapat dihapus'
      });
    }

    await connection.query(
      'DELETE FROM stok_xerafy_tag WHERE id = ?',
      [id]
    );

    await connection.query(`
      UPDATE stok_xerafy
      SET jumlah_stok = GREATEST(jumlah_stok - 1, 0)
      WHERE id = 1
    `);

    await connection.commit();

    res.json({ message: 'Scan Xerafy berhasil dihapus' });
  } catch (error) {
    try {
      await connection.rollback();
    } catch {}

    console.error('ERROR DELETE SCAN XERAFY:', error);
    res.status(500).json({
      message: 'Gagal menghapus scan Xerafy',
      error: error.message
    });
  } finally {
    connection.release();
  }
});

app.get('/api/xerafy-config', async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT start_number FROM xerafy_config WHERE id = 1'
    );

    res.json({ start_number: rows[0]?.start_number || 1 });
  } catch (error) {
    res.status(500).json({
      message: 'Gagal mengambil konfigurasi Xerafy'
    });
  }
});

app.put('/api/xerafy-config', async (req, res) => {
  try {
    const number = Number(req.body.start_number);

    if (!Number.isInteger(number) || number <= 0) {
      return res.status(400).json({
        message: 'Nomor harus berupa angka positif'
      });
    }

    const [used] = await db.query(
      'SELECT id FROM stok_xerafy_tag WHERE number_order = ?',
      [number]
    );

    if (used.length) {
      return res.status(400).json({
        message: `Nomor urut ${number} sudah digunakan`
      });
    }

    await db.query(
      'UPDATE xerafy_config SET start_number = ? WHERE id = 1',
      [number]
    );

    res.json({ message: 'Nomor awal berhasil diperbarui' });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      message: 'Gagal memperbarui nomor awal'
    });
  }
});

app.put('/api/stok-xerafy/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const number = Number(req.body.number_order);

    if (!Number.isInteger(number) || number <= 0) {
      return res.status(400).json({
        message: 'Nomor urut harus berupa angka positif'
      });
    }

    const [check] = await db.query(`
      SELECT id FROM stok_xerafy_tag
      WHERE number_order = ? AND id != ?
    `, [number, id]);

    if (check.length) {
      return res.status(400).json({
        message: `Nomor urut ${number} sudah digunakan`
      });
    }

    await db.query(`
      UPDATE stok_xerafy_tag
      SET number_order = ?
      WHERE id = ?
    `, [number, id]);

    res.json({ message: 'Nomor urut berhasil diperbarui' });
  } catch (error) {
    console.error('ERROR UPDATE STOK XERAFY:', error);
    res.status(500).json({
      message: 'Gagal memperbarui nomor urut'
    });
  }
});

async function startServer() {
  try {
    await createTables();
    await db.query('SELECT 1');

    console.log('Koneksi MySQL berhasil');


// API GET PAIRED RFID STICKER
app.get('/api/paired/sticker', async (req, res) => {
  try {
    const allData = await getRFIDDataWithStatus();

    const pairedData = allData.filter(item =>
      String(item.ktgr || '').trim().toUpperCase() === 'RFID STICKER' &&
      String(item.sticker_status || '').trim().toUpperCase() === 'PROCESSED' &&
      item.rfid &&
      String(item.rfid).trim() !== ''
    );

    res.json({
      success: true,
      total: pairedData.length,
      data: pairedData.map(item => ({
        ...item,
        status: 'PAIRED'
      }))
    });

  } catch (error) {
    console.error('ERROR GET PAIRED STICKER:', error);

    res.status(502).json({
      success: false,
      message: 'Gagal mengambil data Paired RFID Sticker',
      error: error.message
    });
  }
});


// API POST COMPLETE RFID STICKER
app.post('/api/paired/sticker/complete', async (req, res) => {
  const connection = await db.getConnection();

  try {
    const id = Number(req.body.id);

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        success: false,
        message: 'ID tidak valid'
      });
    }

    await connection.beginTransaction();

    const [rows] = await connection.query(`
      SELECT id, sticker_status, rfid
      FROM rfid_data
      WHERE id = ?
        AND UPPER(TRIM(ktgr)) = 'RFID STICKER'
      LIMIT 1
      FOR UPDATE
    `, [id]);

    if (!rows.length) {
      await connection.rollback();

      return res.status(404).json({
        success: false,
        message: 'Data RFID Sticker tidak ditemukan'
      });
    }

    const data = rows[0];
    const status = String(data.sticker_status || '').trim().toUpperCase();

    if (status === 'COMPLETE') {
      await connection.commit();

      return res.json({
        success: true,
        message: 'Data sudah Complete',
        data: { id, status: 'COMPLETE' }
      });
    }

    if (
      status !== 'PROCESSED' ||
      !data.rfid ||
      !String(data.rfid).trim()
    ) {
      await connection.rollback();

      return res.status(409).json({
        success: false,
        message: 'Data belum berstatus Paired'
      });
    }

    await connection.query(`
      UPDATE rfid_data
      SET sticker_status = 'COMPLETE',
          copied_at = COALESCE(copied_at, NOW())
      WHERE id = ?
    `, [id]);

    await connection.commit();

    return res.json({
      success: true,
      message: 'Data berhasil diperbarui menjadi Complete',
      data: {
        id,
        status: 'COMPLETE'
      }
    });

  } catch (error) {
    await connection.rollback();

    console.error('ERROR POST STICKER COMPLETE:', error);

    res.status(500).json({
      success: false,
      message: 'Gagal memperbarui status RFID Sticker',
      error: error.message
    });

  } finally {
    connection.release();
  }
});


    app.listen(PORT, () => {
      console.log(`Backend berjalan di http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Gagal menjalankan backend:', error);
  }
}

startServer();