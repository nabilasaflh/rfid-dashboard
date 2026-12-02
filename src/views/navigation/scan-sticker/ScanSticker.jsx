
import { useEffect, useState } from 'react';
import {
  connectRFIDReader,
  scanRFID,
  stopRFIDScan,
  disconnectRFIDReader,
  isRFIDConnected,
  getRFIDReaderInfo,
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

const normalizeRFID = value => String(value || '').trim().toUpperCase();

export default function ScanSticker() {
  const [data, setData] = useState([]);
  const [selected, setSelected] = useState([]);
  const [lastReload, setLastReload] = useState(null);
  const [lastScanned, setLastScanned] = useState('');
  const [readerStatus, setReaderStatus] = useState('Disconnected');

  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const connected = readerStatus === 'Connected';
  const busy = connecting || disconnecting;

  const checkReader = () => {
    setReaderStatus(isRFIDConnected() ? 'Connected' : 'Disconnected');
  };

  // Ambil data Sticker.
  const fetchData = async () => {
    try {
      setLoading(true);

      const res = await fetch(`${API}/api/stok-sticker`);
      const result = await res.json();

      if (!res.ok) throw new Error(result.message || 'Gagal mengambil data Sticker.');

      const rows = result.data || [];
      setData(rows);
      setSelected(prev => prev.filter(id => rows.some(item => Number(item.id) === Number(id))));
      setLastReload(new Date());
    } catch (error) {
      console.error('[Sticker] Fetch:', error);
    } finally {
      setLoading(false);
    }
  };

  // Connect Reader.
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

  // Disconnect Reader.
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

  // Simpan RFID baru.
  const saveSticker = async rfid => {
    const value = normalizeRFID(rfid);

    const duplicate = data.some(
      item => normalizeRFID(item.rfid) === value
    );

    if (duplicate) {
      alert('RFID ini sudah pernah tercatat. Data tidak ditambahkan kembali.');
      return;
    }

    const maxNumber = data.reduce(
      (max, item) => Math.max(max, Number(item.number_order) || 0),
      0
    );

    const res = await fetch(`${API}/api/stok-sticker`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: [{
          number_order: maxNumber + 1,
          rfid: value,
        }],
      }),
    });

    const result = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(result.message || 'Gagal menyimpan RFID Sticker.');
    }

    await fetchData();
  };

  // Scan Sticker.
  const startScan = async () => {
    if (busy || scanning) return;

    if (!connected) return alert('Hubungkan RFID Reader terlebih dahulu.');

    try {
      setScanning(true);
      setLastScanned('');

      const rfid = await scanRFID();

      if (rfid === null) {
        throw new Error('Tidak ada respons inventory dari reader.');
      }

      const value = normalizeRFID(rfid);

      if (!value) throw new Error('EPC Sticker kosong.');

      setLastScanned(value);
      console.log('[Sticker] RFID:', value);

      await saveSticker(value);
    } catch (error) {
      console.error('[Sticker] Scan:', error);
      alert(error.message || 'Gagal membaca RFID Sticker.');
    } finally {
      setScanning(false);
      checkReader();
    }
  };

  // Stop Scan.
  const stopScan = async () => {
    try {
      await stopRFIDScan();
    } catch (error) {
      console.error('[Sticker] Stop:', error);
    } finally {
      setScanning(false);
      checkReader();
    }
  };

  // Pilih data.
  const toggleSelected = id => {
    setSelected(prev =>
      prev.includes(id)
        ? prev.filter(x => x !== id)
        : [...prev, id]
    );
  };

  const toggleAll = () => {
    const ids = data.map(item => item.id).filter(id => id != null);

    setSelected(prev =>
      ids.every(id => prev.includes(id)) ? [] : ids
    );
  };

  // Hapus data terpilih.
  const deleteSelected = async () => {
    if (!selected.length) return alert('Pilih Sticker yang ingin dihapus.');

    if (!window.confirm(`Hapus ${selected.length} RFID Sticker yang dipilih?`)) return;

    try {
      setDeleting(true);

      for (const id of selected) {
        const res = await fetch(`${API}/api/stok-sticker/${id}`, {
          method: 'DELETE',
        });

        const result = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(result.message || `Gagal menghapus Sticker ${id}.`);
        }
      }

      setSelected([]);
      await fetchData();
      alert('Data Sticker berhasil dihapus.');
    } catch (error) {
      alert(error.message || 'Gagal menghapus data Sticker.');
      await fetchData();
    } finally {
      setDeleting(false);
    }
  };

  // Info Reader.
  const handleReaderInfo = async () => {
    try {
      const info = await getRFIDReaderInfo();
      console.log('[RFID INFO]', info);
      alert(JSON.stringify(info, null, 2));
    } catch (error) {
      alert(error.message || 'Gagal membaca informasi Reader.');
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

  return (
    <div>
      <div style={s.pageTitle}>Daftar Sticker yang telah dipindai</div>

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
      opacity: loading ? 0.6 : 1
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
        {/* Header */}
        <div style={s.header}>
          <div style={s.titleArea}>
            <div style={s.iconBox}>
              <i className="ti ti-scan" />
            </div>
            <div>
              <div style={s.title}>Hasil Scan Sticker</div>
              <div style={s.subtitle}>
                RFID Sticker yang berhasil dibaca oleh perangkat
              </div>
            </div>
          </div>

          <div style={s.scanArea}>
            <span style={{
              color: connected ? '#28a745' : '#78909c',
              fontSize: 11,
            }}>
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
                {' '}
                {connecting ? 'Connecting...' :
                  disconnecting ? 'Disconnecting...' :
                    connected ? 'Disconnect' : 'Connect'}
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
                {' '}
                {scanning ? 'Stop Scan' : 'Scan Sticker'}
              </button>
            </div>
          </div>
        </div>

        {lastScanned && (
          <div style={s.scanResult}>
            <strong>RFID berhasil terbaca:</strong> {lastScanned}
          </div>
        )}

        <button style={btn} onClick={handleReaderInfo}>
          <i className="ti ti-info-circle" /> Cek Info Reader
        </button>

        {/* Summary */}
        <div style={s.summary}>
          <span>Total Sticker: <b>{data.length}</b></span>
          <span>RFID Tersimpan: <b>{data.length}</b></span>
        </div>

        {/* Actions - sama seperti Scan Xerafy */}
        <div style={s.actions}>
          <button
            style={{ ...btn, color: '#dc3545', borderColor: '#dc3545' }}
            disabled={!selected.length || deleting}
            onClick={deleteSelected}
          >
            <i className="ti ti-trash" />
            {' '}
            {deleting ? 'Menghapus...' : `Hapus (${selected.length})`}
          </button>
        </div>

        {/* Table */}
        <div style={s.tableWrap}>
          <table style={s.table}>
            <thead>
              <tr style={{ background: '#eaf0f7' }}>
                {['Pilih', 'No', 'Nomor Urut', 'RFID Sticker', 'Waktu Scan', 'Status'].map(x => (
                  <th key={x} style={s.head}>{x}</th>
                ))}
              </tr>
            </thead>

            <tbody>
              {!data.length ? (
                <tr>
                  <td colSpan={6} style={s.empty}>
                    {loading ? 'Memuat data...' : 'Belum ada Sticker yang dipindai'}
                  </td>
                </tr>
              ) : (
                data.map((item, index) => (
                  <tr key={item.id ?? index} style={s.row}>
                    <td style={s.cell}>
                      <input
                        type="checkbox"
                        checked={selected.includes(item.id)}
                        disabled={item.id == null || deleting}
                        onChange={() => toggleSelected(item.id)}
                      />
                    </td>

                    <td style={s.cell}>{index + 1}</td>
                    <td style={s.cell}>{item.number_order ?? '-'}</td>
                    <td style={s.cell}>{item.rfid || '-'}</td>
                    <td style={s.cell}>{time(item.created_at)}</td>

                    <td style={{
                      ...s.cell,
                      color: '#2e7d32',
                      fontWeight: 600,
                    }}>
                      Tersimpan
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div style={s.info}>
          RFID Sticker yang berhasil dibaca akan otomatis masuk ke database
          dan menambah stok Sticker. Proses pairing dilakukan melalui halaman
          RFID Sticker Request.
        </div>
      </div>
    </div>
  );
}

const s = {
  pageTitle: {
    fontSize: 14, color: '#455A64', marginBottom: 10,
  },
  reload: {
    display: 'flex', justifyContent: 'flex-end',
    alignItems: 'center', gap: 10, marginBottom: 15,
    fontSize: 11, color: '#78909c',
  },
  card: {
    background: '#fff', border: '1px solid #e8edf2',
    borderRadius: 8, padding: 22,
    boxShadow: '0 3px 12px rgba(0,0,0,.07)',
  },
  header: {
    display: 'flex', justifyContent: 'space-between',
    alignItems: 'center', gap: 16,
    flexWrap: 'wrap', marginBottom: 18,
  },
  titleArea: {
    display: 'flex', alignItems: 'center',
    gap: 10, flex: '1 1 220px', minWidth: 0,
  },
  iconBox: {
    width: 52, height: 52, flexShrink: 0,
    display: 'flex', alignItems: 'center',
    justifyContent: 'center', borderRadius: 8,
    background: '#eaf0f7', color: '#234F9A',
    fontSize: 22,
  },
  title: {
    fontSize: 13, fontWeight: 600, color: '#263238',
  },
  subtitle: {
    fontSize: 11, color: '#78909c', marginTop: 5,
  },
  scanArea: {
    display: 'flex', alignItems: 'center',
    justifyContent: 'flex-end', gap: 12,
    flex: '0 0 auto', marginLeft: 'auto',
  },
  scanButtons: {
    display: 'flex', alignItems: 'center',
    justifyContent: 'flex-end', gap: 8,
    flexWrap: 'nowrap', whiteSpace: 'nowrap',
  },
  scanResult: {
    marginBottom: 15, padding: '10px 12px',
    border: '1px solid #c8e6c9', borderRadius: 6,
    background: '#e8f5e9', color: '#2e7d32',
    fontSize: 11, overflowWrap: 'anywhere',
  },
  summary: {
    display: 'flex', flexWrap: 'wrap', gap: 20,
    padding: '12px 0', margin: '12px 0',
    borderTop: '1px solid #eee',
    borderBottom: '1px solid #eee',
    color: '#546e7a', fontSize: 11,
  },
  actions: {
    display: 'flex', justifyContent: 'flex-end',
    gap: 8, flexWrap: 'wrap', marginBottom: 10,
  },
  tableWrap: {
    border: '1px solid #e8edf2',
    borderRadius: 6, overflowX: 'auto',
  },
  table: {
    width: '100%', borderCollapse: 'collapse',
  },
  head: {
    padding: 9, fontSize: 11, fontWeight: 600,
    color: '#263238', textAlign: 'center',
    whiteSpace: 'normal',
  },
  row: {
    borderBottom: '1px solid #eee',
  },
  cell: {
    padding: 8, textAlign: 'center',
    fontSize: 11, color: '#263238',
    overflowWrap: 'anywhere', verticalAlign: 'middle',
  },
  empty: {
    padding: 25, textAlign: 'center',
    fontSize: 11, color: '#78909c',
  },
  info: {
    marginTop: 18, paddingTop: 14,
    borderTop: '1px solid #eee',
    fontSize: 11, color: '#78909c',
    lineHeight: 1.7,
  },
};
