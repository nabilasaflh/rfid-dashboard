import { useEffect, useState } from 'react';
import {
  connectRFIDReader,
  scanRFID,
  stopRFIDScan,
  disconnectRFIDReader,
  isRFIDConnected,
  getRFIDReaderInfo,
  writeRFID as writeRFIDToTag,
} from 'utils/rfidReader';

const API = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

const btn = {
  height: 34, padding: '0 12px', border: '1px solid #dfe5eb',
  borderRadius: 5, background: '#fff', fontSize: 12,
  cursor: 'pointer', whiteSpace: 'nowrap',
};

const time = value => value
  ? new Date(value).toLocaleString('id-ID', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    })
  : '-';

const finalRFID = item =>
  item.final_rfid || item.rfid_final || item.finalRFID || '';

export default function ScanXerafy() {
  const [data, setData] = useState([]);
  const [selected, setSelected] = useState([]);
  const [updatedRFID, setUpdatedRFID] = useState({});
  const [lastReload, setLastReload] = useState(null);
  const [lastScanned, setLastScanned] = useState('');
  const [readerStatus, setReaderStatus] = useState('Disconnected');

  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [showWriteCard, setShowWriteCard] = useState(false);
  const [writeRFID, setWriteRFID] = useState('');
  const [writingRFID, setWritingRFID] = useState(false);
  const [writeMessage, setWriteMessage] = useState('');

  const connected = readerStatus === 'Connected';
  const busy = connecting || disconnecting || writingRFID;

  const checkReader = () =>
    setReaderStatus(isRFIDConnected() ? 'Connected' : 'Disconnected');

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API}/api/scan-xerafy`);
      if (!res.ok) throw new Error('Gagal mengambil data Xerafy.');

      const result = await res.json();
      const rows = Array.isArray(result) ? result : result.data || [];

      setData(rows);
      setSelected(prev => prev.filter(id => rows.some(item => item.id === id)));
      setLastReload(new Date());
    } catch (error) {
      console.error('[Xerafy] Fetch:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleConnect = async () => {
    if (busy || scanning) return;
    try {
      setConnecting(true);
      await connectRFIDReader();
      if (!isRFIDConnected()) throw new Error('Reader belum berhasil terhubung.');
      setReaderStatus('Connected');
    } catch (error) {
      alert(error.message || 'Gagal menghubungkan reader.');
      checkReader();
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (busy || scanning) return;
    try {
      setDisconnecting(true);
      await disconnectRFIDReader();
      setReaderStatus('Disconnected');
      setLastScanned('');
    } catch (error) {
      alert(error.message || 'Gagal memutus koneksi reader.');
      checkReader();
    } finally {
      setDisconnecting(false);
    }
  };

  const startScan = async () => {
    if (busy || scanning) return;
    try {
      setScanning(true);
      setLastScanned('');

      const rfid = await scanRFID();
      if (rfid === null) throw new Error('Tidak ada respons inventory dari reader.');

      setLastScanned(rfid || '(EPC kosong)');
      checkReader();

      const res = await fetch(`${API}/api/scan-xerafy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rfid: rfid || null }),
      });

      const result = await res.json().catch(() => ({}));
      if (res.status === 409) {
        console.warn('[Xerafy] RFID sudah pernah tercatat:', rfid);
        return;
      }
      if (!res.ok) throw new Error(result.message || 'Gagal menyimpan RFID.');
      await fetchData();
    } catch (error) {
      console.error('[Xerafy] Scan:', error);
      alert(error.message || 'Gagal membaca RFID.');
    } finally {
      setScanning(false);
      checkReader();
    }
  };

  const stopScan = async () => {
    try {
      await stopRFIDScan();
      setScanning(false);
      checkReader();
    } catch (error) {
      console.error('[RFID] Stop scan:', error);
    }
  };

  const toggleSelected = id =>
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  const deleteSelected = async () => {
    if (!selected.length) return alert('Pilih Xerafy yang ingin dihapus.');
    if (!window.confirm(`Hapus ${selected.length} Xerafy yang dipilih?`)) return;

    try {
      setDeleting(true);
      for (const id of selected) {
        const res = await fetch(`${API}/api/scan-xerafy/${id}`, { method: 'DELETE' });
        const result = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(result.message || `Gagal menghapus data ${id}.`);
      }
      setSelected([]);
      await fetchData();
    } catch (error) {
      alert(error.message || 'Gagal menghapus data.');
      await fetchData();
    } finally {
      setDeleting(false);
    }
  };

  const openWriteCard = () => {
    setWriteRFID('');
    setWriteMessage('');
    setShowWriteCard(true);
  };

  const handleWriteRFID = async () => {
    const epc = writeRFID.trim().toUpperCase();

    const normalizeEPC = value =>
      String(value || '')
        .replace(/[\s:-]/g, '')
        .toUpperCase();

    if (!/^(?:[0-9A-F]{4}){1,15}$/.test(epc)) {
      setWriteMessage(
        'EPC harus HEX dengan panjang kelipatan 4, maksimal 60 karakter (30 byte).'
      );
      return;
    }

    if (writingRFID || scanning) {
      setWriteMessage('Reader sedang digunakan.');
      return;
    }

    if (!connected) {
      setWriteMessage('Hubungkan reader terlebih dahulu.');
      return;
    }

    if (selected.length !== 1) {
      setWriteMessage('Pilih tepat satu data Xerafy.');
      return;
    }

    const id = selected[0];

    setWritingRFID(true);
    setWriteMessage('Memvalidasi EPC tujuan...');

    let physicalVerified = false;

    try {
      // Ambil data terbaru.
      const check = await fetch(`${API}/api/scan-xerafy`);
      const records = await check.json().catch(() => []);

      if (!check.ok || !Array.isArray(records)) {
        throw new Error('Gagal mengambil data Xerafy.');
      }

      const selectedRecord = records.find(
        item => Number(item.id) === Number(id)
      );

      if (!selectedRecord) {
        throw new Error('Data Xerafy tidak ditemukan.');
      }

      if (
        String(selectedRecord.status || '').toUpperCase() !== 'AVAILABLE'
      ) {
        throw new Error('Xerafy sudah digunakan dan tidak dapat diubah.');
      }

      // Validasi EPC tujuan agar tidak duplikat.
      const duplicate = records.find(item =>
        Number(item.id) !== Number(id) &&
        normalizeEPC(item.rfid) === epc
      );

      if (duplicate) {
        throw new Error('EPC tujuan sudah digunakan oleh data Xerafy lain.');
      }

      const oldEPC = normalizeEPC(selectedRecord.rfid);

      if (!oldEPC) {
        throw new Error(
          'EPC lama tidak ditemukan di database. Scan tag terlebih dahulu.'
        );
      }

      if (oldEPC === epc) {
        throw new Error('EPC baru sama dengan EPC yang sekarang.');
      }

      console.log('[WRITE] EPC lama:', oldEPC);
      console.log('[WRITE] EPC baru:', epc);

      // Kirim perintah WRITE satu kali saja.
      // Error ACK tidak langsung dianggap sebagai kegagalan fisik.
      let writeError = null;

      setWriteMessage('Mengirim perintah WRITE...');

      try {
        const result = await writeRFIDToTag(epc, oldEPC, 3000);
        console.log('[WRITE] Respons reader:', result);
      } catch (error) {
        writeError = error;
        console.warn(
          '[WRITE] Respons WRITE tidak diterima dengan normal:',
          error.message
        );
      }

      // Verifikasi berdasarkan EPC fisik.
      setWriteMessage('Memverifikasi EPC pada tag...');

      let actualEPC = '';

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          console.log(`[WRITE] Verifikasi ${attempt}/3`);

          const scanned = await scanRFID(2500);
          actualEPC = normalizeEPC(scanned);

          console.log('[WRITE] EPC hasil scan:', actualEPC || '(tidak terbaca)');

          if (actualEPC === epc) {
            physicalVerified = true;
            break;
          }
        } catch (scanError) {
          console.warn(
            `[WRITE] Verifikasi ${attempt} gagal:`,
            scanError.message
          );
        }
      }

      // EPC fisik harus benar-benar sesuai.
      if (!physicalVerified) {
        throw new Error(
          actualEPC
            ? `EPC belum berubah sesuai tujuan. EPC terbaca: ${actualEPC}`
            : `Tag belum dapat diverifikasi. ${
                writeError?.message || 'Tidak ada EPC yang terbaca.'
              }`
        );
      }

      console.log('[WRITE] EPC fisik berhasil diverifikasi:', epc);

      // Update database hanya setelah EPC fisik cocok.
      setWriteMessage('WRITE berhasil. Memperbarui database...');

      const update = await fetch(`${API}/api/scan-xerafy/${id}/rfid`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rfid: epc }),
      });

      const updateResult = await update.json().catch(() => ({}));

      if (!update.ok) {
        throw new Error(
          `Tag fisik berhasil ditulis, tetapi database gagal diperbarui: ${
            updateResult.message || 'Kesalahan server'
          }`
        );
      }

      setUpdatedRFID(prev => ({
        ...prev,
        [id]: epc,
      }));

      setLastScanned(epc);

      await fetchData();

      setWriteMessage(`WRITE berhasil! EPC baru: ${epc}`);

      console.log('[WRITE] Berhasil:', {
        id,
        oldEPC,
        newEPC: epc,
      });

    } catch (error) {
      console.error('[WRITE] Error:', error);

      setWriteMessage(
        physicalVerified
          ? `Tag berhasil ditulis, tetapi database bermasalah: ${error.message}`
          : error.message || 'WRITE belum berhasil.'
      );

    } finally {
      setWritingRFID(false);
      checkReader();
    }
  };

  useEffect(() => {
    fetchData();
    checkReader();
    const interval = setInterval(() => {
      fetchData();
      checkReader();
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const pairedCount = data.filter(item => finalRFID(item)).length;

  return (
    <div>
      <div style={s.pageTitle}>Daftar Xerafy yang telah dipindai</div>

      <div style={s.reload}>
        <span>Last Reload: {time(lastReload)}</span>
        <button
          onClick={() => {
            fetchData();
            checkReader();
          }}
          disabled={loading}
          style={{
            border: 'none',
            background: '#f1f5f9',
            color: '#234F9A',
            borderRadius: 5,
            padding: '7px 11px',
            fontSize: 10,
            cursor: loading ? 'not-allowed' : 'pointer',
            opacity: loading ? 0.6 : 1,
          }}
        >
          <i
            className={`ti ${loading ? 'ti-loader' : 'ti-refresh'}`}
            style={{ marginRight: 6 }}
          />
          {loading ? 'Loading...' : 'Refresh'}
        </button>
      </div>

      <div style={s.card}>
        <div style={s.header}>
          <div style={s.titleArea}>
            <div style={s.iconBox}><i className="ti ti-scan" /></div>
            <div>
              <div style={s.title}>Hasil Scan Xerafy</div>
              <div style={s.subtitle}>Xerafy yang berhasil dibaca oleh perangkat</div>
            </div>
          </div>

          <div style={s.scanArea}>
            <span style={{ color: connected ? '#28a745' : '#78909c', fontSize: 11 }}>
              ● Reader {readerStatus}
            </span>
            <div style={s.scanButtons}>
              <button
                style={{
                  ...btn,
                  color: connected ? '#dc3545' : '#28a745',
                  borderColor: connected ? '#dc3545' : '#28a745',
                }}
                disabled={busy || scanning}
                onClick={connected ? handleDisconnect : handleConnect}
              >
                <i className={connected ? 'ti ti-plug-off' : 'ti ti-plug'} />
                {' '}{connecting ? 'Connecting...' : disconnecting ? 'Disconnecting...' : connected ? 'Disconnect' : 'Connect'}
              </button>

              <button
                style={{
                  ...btn,
                  background: scanning ? '#dc3545' : '#234F9A',
                  color: '#fff',
                  borderColor: scanning ? '#dc3545' : '#234F9A',
                }}
                disabled={busy}
                onClick={scanning ? stopScan : startScan}
              >
                <i className={scanning ? 'ti ti-player-stop' : 'ti ti-scan'} />
                {' '}{scanning ? 'Stop Scan' : 'Scan Xerafy'}
              </button>
            </div>
          </div>
        </div>

        {lastScanned && (
          <div style={s.scanResult}>
            <strong>RFID berhasil terbaca:</strong> {lastScanned}
          </div>
        )}

        <button style={btn} onClick={async () => {
          try {
            const info = await getRFIDReaderInfo();
            console.log('[RFID INFO]', info);
            alert(JSON.stringify(info, null, 2));
          } catch (error) {
            alert(error.message);
          }
        }}>
          <i className="ti ti-info-circle" /> Cek Info Reader
        </button>

        <div style={s.summary}>
          <span>Total Xerafy: <b>{data.length}</b></span>
          <span>Sudah Pairing: <b>{pairedCount}</b></span>
          <span>Belum Pairing: <b>{data.length - pairedCount}</b></span>
        </div>

        <div style={s.actions}>
          <button
            style={{ ...btn, color: '#234F9A', borderColor: '#234F9A' }}
            disabled={!selected.length || writingRFID || disconnecting}
            onClick={openWriteCard}
          >
            <i className="ti ti-pencil" /> Write RFID ({selected.length})
          </button>
          <button
            style={{ ...btn, color: '#dc3545', borderColor: '#dc3545' }}
            disabled={!selected.length || deleting}
            onClick={deleteSelected}
          >
            <i className="ti ti-trash" /> {deleting ? 'Menghapus...' : `Hapus (${selected.length})`}
          </button>
        </div>

        <div style={s.tableWrap}>
          <table style={s.table}>
            <thead>
              <tr style={{ background: '#eaf0f7' }}>
                {['Pilih', 'No', 'RFID Sementara', 'Waktu Scan', 'Waktu Pairing', 'Status Pairing'].map(x =>
                  <th key={x} style={s.head}>{x}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {!data.length ? (
                <tr>
                  <td colSpan={6} style={s.empty}>
                    {loading ? 'Memuat data...' : 'Belum ada Xerafy yang dipindai'}
                  </td>
                </tr>
              ) : data.map((item, index) => {
                const final = finalRFID(item);
                const paired = Boolean(String(final).trim());
                const canDelete = !paired && item.status !== 'USED';

                return (
                  <tr key={item.id ?? index} style={s.row}>
                    <td style={s.cell}>
                      <input
                        type="checkbox"
                        checked={selected.includes(item.id)}
                        disabled={!canDelete || item.id == null}
                        onChange={() => toggleSelected(item.id)}
                      />
                    </td>
                    <td style={s.cell}>{index + 1}</td>
                    <td style={s.cell}>{updatedRFID[item.id] || item.rfid || '-'}</td>
                    <td style={s.cell}>{time(item.scanned_at || item.scan_time || item.created_at)}</td>
                    <td style={s.cell}>{time(item.paired_at || item.pairing_at || item.waktu_pairing || item.tanggal_keluar)}</td>
                    <td style={{ ...s.cell, color: paired ? '#2e7d32' : '#9a7600', fontWeight: 600 }}>
                      {paired ? 'Sudah Dipasangkan' : 'Belum Dipasangkan'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div style={s.info}>
          Waktu Scan tercatat saat Xerafy dipindai. Waktu Pairing tercatat saat
          Xerafy dipasangkan dengan RFID final.
        </div>
      </div>

      {showWriteCard && (
        <div style={s.overlay} onClick={() => !writingRFID && setShowWriteCard(false)}>
          <div style={s.modal} onClick={e => e.stopPropagation()}>
            <div style={s.modalHeader}>
              <div>
                <div style={s.modalTitle}>Write RFID</div>
                <div style={s.subtitle}>{selected.length} data dipilih</div>
              </div>
              <button style={s.close} disabled={writingRFID} onClick={() => setShowWriteCard(false)}>
                <i className="ti ti-x" />
              </button>
            </div>

            <label style={s.label}>Nomor RFID Baru</label>
            <input
              autoFocus
              value={writeRFID}
              disabled={writingRFID}
              onChange={e => { setWriteRFID(e.target.value); setWriteMessage(''); }}
              placeholder="Masukkan RFID"
              style={s.input}
            />

            {writeMessage && (
              <div style={{
                ...s.message,
                color: writeMessage.startsWith('WRITE berhasil') ? '#2e7d32' :
                  (writeMessage.startsWith('Mengirim') ||
                   writeMessage.startsWith('Memverifikasi')) ? '#234F9A' : '#c62828',
              }}>
                {writeMessage}
              </div>
            )}

            <div style={s.modalActions}>
              <button style={btn} disabled={writingRFID} onClick={() => setShowWriteCard(false)}>
                Batal
              </button>
              <button
                style={{ ...btn, background: '#234F9A', color: '#fff', borderColor: '#234F9A' }}
                disabled={writingRFID || disconnecting || !connected}
                onClick={handleWriteRFID}
              >
                {writingRFID ? 'Memproses...' : 'Write RFID'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  pageTitle: { fontSize: 14, color: '#455A64', marginBottom: 10 },
  reload: { display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10, marginBottom: 15, fontSize: 11, color: '#78909c' },
  card: { background: '#fff', border: '1px solid #e8edf2', borderRadius: 8, padding: 22, boxShadow: '0 3px 12px rgba(0,0,0,.07)' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 18 },
  titleArea: { display: 'flex', alignItems: 'center', gap: 10, flex: '1 1 220px', minWidth: 0 },
  iconBox: { width: 38, height: 38, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 7, background: '#eaf0f7', color: '#234F9A', fontSize: 20 },
  title: { fontSize: 13, fontWeight: 600, color: '#263238' },
  subtitle: { fontSize: 11, color: '#78909c', marginTop: 3 },
  scanArea: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 12, flex: '0 0 auto', marginLeft: 'auto', minWidth: 0 },
  scanButtons: { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, flexWrap: 'nowrap', whiteSpace: 'nowrap' },
  scanResult: { marginBottom: 15, padding: '10px 12px', border: '1px solid #c8e6c9', borderRadius: 6, background: '#e8f5e9', color: '#2e7d32', fontSize: 11, overflowWrap: 'anywhere' },
  summary: { display: 'flex', flexWrap: 'wrap', gap: 20, padding: '12px 0', margin: '12px 0', borderTop: '1px solid #eee', borderBottom: '1px solid #eee', color: '#546e7a', fontSize: 11 },
  actions: { display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap', marginBottom: 10 },
  tableWrap: { border: '1px solid #e8edf2', borderRadius: 6, overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse' },
  head: { padding: 9, fontSize: 11, fontWeight: 600, color: '#263238', textAlign: 'center', whiteSpace: 'normal' },
  row: { borderBottom: '1px solid #eee' },
  cell: { padding: 8, textAlign: 'center', fontSize: 11, color: '#263238', overflowWrap: 'anywhere' },
  empty: { padding: 25, textAlign: 'center', fontSize: 11, color: '#78909c' },
  info: { marginTop: 18, paddingTop: 14, borderTop: '1px solid #eee', fontSize: 11, color: '#78909c' },
  overlay: { position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,.4)', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: 16 },
  modal: { width: '100%', maxWidth: 420, boxSizing: 'border-box', background: '#fff', borderRadius: 10, padding: 22, boxShadow: '0 10px 35px rgba(0,0,0,.2)' },
  modalHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 22 },
  modalTitle: { fontSize: 16, fontWeight: 600, color: '#263238', marginBottom: 4 },
  close: { border: 0, background: 'transparent', fontSize: 18, cursor: 'pointer', color: '#78909c' },
  label: { display: 'block', fontSize: 12, fontWeight: 600, color: '#455A64', marginBottom: 8 },
  input: { boxSizing: 'border-box', width: '100%', height: 40, padding: '0 12px', border: '1px solid #dfe5eb', borderRadius: 5, fontSize: 12, outlineColor: '#234F9A' },
  message: { marginTop: 10, fontSize: 11, lineHeight: 1.5, overflowWrap: 'anywhere' },
  modalActions: { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 22 },
};