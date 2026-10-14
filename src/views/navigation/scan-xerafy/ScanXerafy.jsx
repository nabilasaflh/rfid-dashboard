import { useEffect, useState } from 'react';
import {
  connectRFIDReader,
  scanRFID,
  stopRFIDScan
} from 'utils/rfidReader';

const API = 'http://localhost:5000';

const formatTime = value =>
  value
    ? new Date(value).toLocaleString('id-ID', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '-';

const getFinalRFID = item =>
  item.final_rfid || item.rfid_final || item.finalRFID || '';

const getPairingTime = item =>
  item.paired_at || item.pairing_at || item.waktu_pairing || item.tanggal_keluar || '';

const getScanTime = item =>
  item.scanned_at || item.scan_time || item.created_at || '';

const button = {
  height: 34,
  padding: '0 12px',
  border: '1px solid #dfe5eb',
  borderRadius: 5,
  background: '#fff',
  fontSize: 12,
  cursor: 'pointer',
  boxShadow: '0 2px 6px rgba(0,0,0,0.06)'
};

export default function ScanXerafy() {
  const [data, setData] = useState([]);
  const [selected, setSelected] = useState([]);
  const [lastReload, setLastReload] = useState(null);
  const [lastScanned, setLastScanned] = useState('');
  const [readerStatus, setReaderStatus] = useState('Disconnected');
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API}/api/scan-xerafy`);
      if (!res.ok) throw new Error('Gagal mengambil data Xerafy');

      const result = await res.json();
      const rows = Array.isArray(result) ? result : result.data || [];

      setData(rows);
      setSelected(prev => prev.filter(id => rows.some(item => item.id === id)));
      setLastReload(new Date());
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const checkReader = async () => {
    try {
      const ports = await navigator.serial?.getPorts();
      setReaderStatus(ports?.length ? 'Connected' : 'Disconnected');
    } catch {
      setReaderStatus('Disconnected');
    }
  };

  const startScan = async () => {
    try {
      setScanning(true);
      setLastScanned('');

      await connectRFIDReader();
      setReaderStatus('Connected');

      const rfid = await scanRFID();
      if (!rfid) throw new Error('RFID Xerafy belum terbaca.');

      setLastScanned(rfid);

      const res = await fetch(`${API}/api/scan-xerafy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rfid })
      });

      const result = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(result.message || 'Gagal menyimpan RFID');

      await fetchData();
    } catch (error) {
      console.error('Scan Xerafy:', error);
      alert(error.message || 'Gagal membaca RFID Xerafy');
    } finally {
      setScanning(false);
    }
  };

  const stopScan = async () => {
  try {
    await stopRFIDScan();
  } catch (error) {
    console.error('Stop scan error:', error);
  } finally {
    setScanning(false);
    setReaderStatus('Disconnected');
  }
};

  const deleteSelected = async () => {
    if (!selected.length) return alert('Pilih Xerafy yang ingin dihapus.');
    if (!window.confirm(`Hapus ${selected.length} Xerafy yang dipilih?`)) return;

    try {
      setDeleting(true);

      for (const id of selected) {
        const res = await fetch(`${API}/api/scan-xerafy/${id}`, {
          method: 'DELETE'
        });
        const result = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(result.message || `Gagal menghapus data ${id}`);
        }
      }

      setSelected([]);
      await fetchData();
    } catch (error) {
      console.error(error);
      alert(error.message);
      await fetchData();
    } finally {
      setDeleting(false);
    }
  };

  const toggleSelected = id =>
    setSelected(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );

  useEffect(() => {
    fetchData();
    checkReader();

    const interval = setInterval(() => {
      fetchData();
      checkReader();
    }, 5000);

    return () => clearInterval(interval);
  }, []);

  const pairedCount = data.filter(item => getFinalRFID(item)).length;

  return (
    <div>
      <div style={{ fontSize: 14, color: '#455A64', marginBottom: 10 }}>
        Daftar Xerafy yang telah dipindai
      </div>

      <div style={styles.reloadBar}>
        <span style={{ fontSize: 11, color: '#78909c' }}>
          Last Reload: {formatTime(lastReload)}
        </span>
        <button
          style={{ ...button, width: 34, color: '#234F9A' }}
          disabled={loading}
          title="Reload"
          onClick={() => {
            fetchData();
            checkReader();
          }}
        >
          <i className="ti ti-refresh" />
        </button>
      </div>

      <div style={styles.card}>
        <div style={styles.header}>
          <div style={styles.titleArea}>
            <div style={styles.iconBox}>
              <i className="ti ti-scan" />
            </div>
            <div>
              <div style={styles.title}>Hasil Scan Xerafy</div>
              <div style={styles.subtitle}>
                Xerafy yang berhasil dibaca oleh perangkat
              </div>
            </div>
          </div>

          <div style={styles.scanArea}>
            <span style={{
              fontSize: 11,
              color: readerStatus === 'Connected' ? '#28a745' : '#78909c'
            }}>
              ● Reader {readerStatus}
            </span>

            <button
              style={{
                ...button,
                background: scanning ? '#dc3545' : '#234F9A',
                color: '#fff'
              }}
              onClick={scanning ? stopScan : startScan}
            >
              <i
                className={scanning ? 'ti ti-player-stop' : 'ti ti-scan'}
                style={{ marginRight: 5 }}
              />
              {scanning ? 'Stop Scan' : 'Scan Xerafy'}
            </button>
          </div>
        </div>

        {lastScanned && (
          <div style={styles.scanResult}>
            <strong>RFID berhasil terbaca:</strong> {lastScanned}
          </div>
        )}

        <div style={styles.summary}>
          <span>Total Xerafy: <strong>{data.length}</strong></span>
          <span>Sudah Pairing: <strong>{pairedCount}</strong></span>
          <span>Belum Pairing: <strong>{data.length - pairedCount}</strong></span>
        </div>

        <div style={styles.deleteArea}>
          <button
            style={{
              ...button,
              borderColor: '#dc3545',
              color: '#dc3545',
              opacity: !selected.length || deleting ? 0.5 : 1
            }}
            disabled={!selected.length || deleting}
            onClick={deleteSelected}
          >
            <i className="ti ti-trash" style={{ marginRight: 5 }} />
            {deleting ? 'Menghapus...' : `Hapus${selected.length ? ` (${selected.length})` : ''}`}
          </button>
        </div>

        <div style={styles.tableWrap}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#eaf0f7' }}>
                {[
                  'Pilih',
                  'No',
                  'RFID Sementara',
                  'RFID Final',
                  'Waktu Scan',
                  'Waktu Pairing',
                  'Status Pairing'
                ].map(column => (
                  <th key={column} style={styles.head}>{column}</th>
                ))}
              </tr>
            </thead>

            <tbody>
              {!data.length ? (
                <tr>
                  <td colSpan={7} style={styles.empty}>
                    {loading ? 'Memuat data...' : 'Belum ada Xerafy yang dipindai'}
                  </td>
                </tr>
              ) : (
                data.map((item, index) => {
                  const finalRFID = getFinalRFID(item);
                  const pairingTime = getPairingTime(item);
                  const paired = Boolean(String(finalRFID).trim());
                  const canDelete = !paired && item.status !== 'USED';

                  return (
                    <tr
                      key={item.id ?? index}
                      style={{ borderBottom: '1px solid #eee' }}
                    >
                      <td style={styles.cell}>
                        <input
                          type="checkbox"
                          checked={selected.includes(item.id)}
                          disabled={!canDelete || item.id == null}
                          onChange={() => toggleSelected(item.id)}
                        />
                      </td>
                      <td style={styles.cell}>{index + 1}</td>
                      <td style={styles.cell}>{item.rfid || '-'}</td>
                      <td style={styles.cell}>{finalRFID || '-'}</td>
                      <td style={styles.cell}>{formatTime(getScanTime(item))}</td>
                      <td style={styles.cell}>{formatTime(pairingTime)}</td>
                      <td style={{
                        ...styles.cell,
                        color: paired ? '#2e7d32' : '#9a7600',
                        fontWeight: 600
                      }}>
                        {paired ? 'Sudah Dipasangkan' : 'Belum Dipasangkan'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div style={styles.info}>
          Waktu Scan tercatat saat Xerafy dipindai. Waktu Pairing tercatat saat
          Xerafy dipasangkan dengan RFID final. Data diperbarui otomatis setiap
          5 detik.
        </div>
      </div>
    </div>
  );
}

const styles = {
  reloadBar: {
    display: 'flex',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
    marginBottom: 15
  },
  card: {
    background: '#fff',
    border: '1px solid #e8edf2',
    borderRadius: 8,
    padding: 22,
    boxShadow: '0 3px 12px rgba(0,0,0,0.07)'
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
    marginBottom: 18
  },
  titleArea: { display: 'flex', alignItems: 'center', gap: 10 },
  iconBox: {
    width: 38,
    height: 38,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7,
    background: '#eaf0f7',
    color: '#234F9A',
    fontSize: 20
  },
  title: { fontSize: 13, fontWeight: 600, color: '#263238' },
  subtitle: { fontSize: 11, color: '#78909c', marginTop: 3 },
  scanArea: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  scanResult: {
    marginBottom: 15,
    padding: '10px 12px',
    border: '1px solid #c8e6c9',
    borderRadius: 6,
    background: '#e8f5e9',
    color: '#2e7d32',
    fontSize: 11,
    overflowWrap: 'anywhere'
  },
  summary: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 20,
    padding: '12px 0',
    marginBottom: 12,
    borderTop: '1px solid #eee',
    borderBottom: '1px solid #eee',
    color: '#546e7a',
    fontSize: 11
  },
  deleteArea: {
    display: 'flex',
    justifyContent: 'flex-end',
    marginBottom: 10
  },
  tableWrap: {
    border: '1px solid #e8edf2',
    borderRadius: 6,
    overflowX: 'auto'
  },
  head: {
    padding: 9,
    fontSize: 11,
    fontWeight: 600,
    color: '#263238',
    textAlign: 'center',
    whiteSpace: 'normal'
  },
  cell: {
    padding: 8,
    textAlign: 'center',
    fontSize: 11,
    color: '#263238',
    overflowWrap: 'anywhere'
  },
  empty: {
    padding: 25,
    textAlign: 'center',
    fontSize: 11,
    color: '#78909c'
  },
  info: {
    marginTop: 18,
    paddingTop: 14,
    borderTop: '1px solid #eee',
    fontSize: 11,
    color: '#78909c'
  }
};