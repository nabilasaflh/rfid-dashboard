
import { useEffect, useState } from 'react';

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

const getStatus = item =>
  String(item.status || item.sticker_status || 'AVAILABLE').toUpperCase() === 'USED'
    ? 'USED'
    : 'AVAILABLE';

const statusStyle = status => ({
  display: 'inline-block',
  padding: '5px 10px',
  borderRadius: 5,
  fontSize: 10,
  fontWeight: 600,
  color: status === 'USED' ? '#c62828' : '#2e7d32',
  background: status === 'USED' ? '#ffebee' : '#e8f5e9'
});

const cell = {
  padding: '9px 6px',
  textAlign: 'center',
  fontSize: 11,
  color: '#263238',
  verticalAlign: 'middle',
  overflowWrap: 'anywhere'
};

export default function StokSticker() {
  const [data, setData] = useState([]);
  const [lastReload, setLastReload] = useState(null);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [loading, setLoading] = useState(false);
  const [copiedRFID, setCopiedRFID] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('copiedRFID') || '[]');
      return Array.isArray(saved) ? saved.map(String) : [];
    } catch {
      return [];
    }
  });

  const [editMode, setEditMode] = useState(false);
  const [editedNumbers, setEditedNumbers] = useState({});

  const available = data.filter(item => getStatus(item) === 'AVAILABLE').length;
  const used = data.length - available;

  const fetchStok = async () => {
    try {
      setLoading(true);

      const res = await fetch(`${API}/api/stok-sticker`);
      const result = await res.json();

      if (!res.ok) throw new Error(result.message);

      setData(Array.isArray(result.data) ? result.data : []);
      setUpdatedAt(result.updated_at);
      setLastReload(new Date());
    } catch (error) {
      console.error('[Stok Sticker]', error);
      alert(error.message || 'Gagal mengambil stok Sticker');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStok();
  }, []);

  const copyRFID = async rfid => {
    try {
      const value = String(rfid || '');
      if (!value) return alert('RFID tidak tersedia.');

      await navigator.clipboard.writeText(value);

      setCopiedRFID(prev => {
        const updated = [...new Set([...prev, value])];
        localStorage.setItem('copiedRFID', JSON.stringify(updated));
        return updated;
      });
    } catch (error) {
      console.error(error);
      alert('RFID gagal dicopy');
    }
  };

  const startEdit = () => {
    const numbers = {};
    data.forEach(item => {
      numbers[item.id] = item.number_order;
    });

    setEditedNumbers(numbers);
    setEditMode(true);
  };

  const saveNumbers = async () => {
    try {
      const numbers = data.map(item =>
        Number(editedNumbers[item.id] ?? item.number_order)
      );

      if (
        numbers.some(n => !Number.isInteger(n) || n <= 0) ||
        new Set(numbers).size !== numbers.length
      ) {
        return alert('Nomor urut tidak valid atau ada yang sama.');
      }

      for (const item of data) {
        const number = Number(
          editedNumbers[item.id] ?? item.number_order
        );

        if (number === Number(item.number_order)) continue;

        const res = await fetch(`${API}/api/stok-sticker/${item.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ number_order: number })
        });

        const result = await res.json();
        if (!res.ok) throw new Error(result.message);
      }

      setEditMode(false);
      setEditedNumbers({});
      await fetchStok();
      alert('Nomor urut berhasil diperbarui');
    } catch (error) {
      console.error(error);
      alert(error.message || 'Gagal memperbarui nomor urut');
    }
  };

  return (
    <div>
      <div style={s.pageTitle}>
        Daftar RFID Sticker
      </div>

      <div style={s.reload}>
        <span>Last Reload: {formatTime(lastReload)}</span>
        <button
  onClick={fetchStok}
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
        {/* Ringkasan stok */}
        <div style={s.summary}>
          <div style={s.summaryItem}>
            <div style={s.summaryIcon}>
              <i className="ti ti-sticker" />
            </div>
            <div>
              <div style={s.summaryLabel}>Total Sticker</div>
              <div style={s.summaryNumber}>{data.length}</div>
            </div>
          </div>

          <div style={s.summaryItem}>
            <div style={{ ...s.summaryIcon, color: '#2e7d32', background: '#e8f5e9' }}>
              <i className="ti ti-package" />
            </div>
            <div>
              <div style={s.summaryLabel}>Tersedia</div>
              <div style={{ ...s.summaryNumber, color: '#2e7d32' }}>
                {available}
              </div>
            </div>
          </div>

          <div style={s.summaryItem}>
            <div style={{ ...s.summaryIcon, color: '#c62828', background: '#ffebee' }}>
              <i className="ti ti-package-export" />
            </div>
            <div>
              <div style={s.summaryLabel}>Terpakai</div>
              <div style={{ ...s.summaryNumber, color: '#c62828' }}>
                {used}
              </div>
            </div>
          </div>
        </div>

        {/* Tabel */}
        <div style={{ marginTop: 22 }}>
          <div style={s.tableHeader}>
            <div style={s.tableTitle}>Data RFID Sticker</div>

            {!editMode ? (
              <button onClick={startEdit} style={s.primaryButton}>
                <i className="ti ti-edit" /> Edit Nomor Urut
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => {
                    setEditMode(false);
                    setEditedNumbers({});
                  }}
                  style={s.cancelButton}
                >
                  Batal
                </button>
                <button onClick={saveNumbers} style={s.primaryButton}>
                  <i className="ti ti-device-floppy" /> Simpan
                </button>
              </div>
            )}
          </div>

          <div style={s.tableWrap}>
            <table style={s.table}>
              <colgroup>
                <col style={{ width: '9%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '25%' }} />
                <col style={{ width: '17%' }} />
                <col style={{ width: '17%' }} />
                <col style={{ width: '20%' }} />
              </colgroup>

              <thead>
                <tr style={{ background: '#eaf0f7' }}>
                  {[
                    'No',
                    'Nomor Urut',
                    'RFID Sticker',
                    'Tanggal Masuk',
                    'Tanggal Keluar',
                    'Status'
                  ].map(title => (
                    <th key={title} style={s.th}>{title}</th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {data.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={s.empty}>
                      {loading ? 'Memuat data...' : 'Belum ada RFID Sticker'}
                    </td>
                  </tr>
                ) : (
                  data.map((item, index) => {
                    const status = getStatus(item);
                    const isCopied = copiedRFID.includes(String(item.rfid || ''));

                    return (
                      <tr key={item.id} style={s.row}>
                        <td style={cell}>{index + 1}</td>

                        <td style={cell}>
                          {editMode ? (
                            <input
                              type="number"
                              min="1"
                              value={editedNumbers[item.id] ?? item.number_order ?? ''}
                              onChange={e =>
                                setEditedNumbers(prev => ({
                                  ...prev,
                                  [item.id]: e.target.value
                                }))
                              }
                              style={s.numberInput}
                            />
                          ) : (
                            item.number_order ?? '-'
                          )}
                        </td>

                        <td style={cell}>
                          <div style={s.rfidCell}>
                            <span style={{
                              textDecoration: isCopied ? 'line-through' : 'none'
                            }}>
                              {item.rfid || '-'}
                            </span>

                            {item.rfid && (
                              <button
                                onClick={() => copyRFID(item.rfid)}
                                title="Copy RFID"
                                style={s.copyButton}
                              >
                                <i className="ti ti-copy" />
                              </button>
                            )}
                          </div>
                        </td>

                        <td style={cell}>
                          {formatTime(item.created_at)}
                        </td>

                        <td style={cell}>
                          {formatTime(item.tanggal_keluar)}
                        </td>

                        <td style={cell}>
                          <span style={statusStyle(status)}>
                            {status === 'USED' ? 'Terpakai' : 'Tersedia'}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div style={s.footer}>
          <span>Terakhir diperbarui</span>
          <span style={{ color: '#263238' }}>
            {formatTime(updatedAt)}
          </span>
        </div>
      </div>
    </div>
  );
}

const s = {
  pageTitle: {
    fontSize: 14,
    color: '#455A64',
    marginBottom: 10
  },
  reload: {
    display: 'flex',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 10,
    marginBottom: 15,
    fontSize: 11,
    color: '#78909c'
  },
  reloadButton: {
    width: 34,
    height: 34,
    border: '1px solid #dfe5eb',
    borderRadius: 5,
    background: '#fff',
    color: '#234F9A',
    cursor: 'pointer'
  },
  card: {
    background: '#fff',
    border: '1px solid #e8edf2',
    borderRadius: 8,
    padding: 22,
    boxShadow: '0 3px 12px rgba(0,0,0,.07)'
  },
  summary: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: 16
  },
  summaryItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: 18,
    border: '1px solid #e8edf2',
    borderRadius: 8,
    background: '#f8fafc'
  },
  summaryIcon: {
    width: 42,
    height: 42,
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 7,
    background: '#eaf0f7',
    color: '#234F9A',
    fontSize: 20
  },
  summaryLabel: {
    fontSize: 11,
    color: '#78909c'
  },
  summaryNumber: {
    fontSize: 27,
    fontWeight: 600,
    color: '#263238'
  },
  tableHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10
  },
  tableTitle: {
    fontSize: 13,
    fontWeight: 600,
    color: '#263238'
  },
  primaryButton: {
    border: 'none',
    background: '#234F9A',
    color: '#fff',
    borderRadius: 5,
    padding: '8px 12px',
    fontSize: 10,
    cursor: 'pointer'
  },
  cancelButton: {
    border: '1px solid #dfe5eb',
    background: '#fff',
    borderRadius: 5,
    padding: '8px 12px',
    fontSize: 10,
    cursor: 'pointer'
  },
  tableWrap: {
    border: '1px solid #e8edf2',
    borderRadius: 6,
    overflowX: 'auto'
  },
  table: {
    width: '100%',
    minWidth: 680,
    tableLayout: 'fixed',
    borderCollapse: 'collapse'
  },
  th: {
    padding: 10,
    fontSize: 11,
    color: '#263238',
    textAlign: 'center',
    fontWeight: 600
  },
  row: {
    borderBottom: '1px solid #eee'
  },
  empty: {
    padding: 20,
    textAlign: 'center',
    fontSize: 11,
    color: '#78909c'
  },
  numberInput: {
    width: 75,
    height: 30,
    border: '1px solid #dfe3e8',
    borderRadius: 5,
    textAlign: 'center',
    fontSize: 11
  },
  rfidCell: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    overflowWrap: 'anywhere'
  },
  copyButton: {
    border: 'none',
    background: 'transparent',
    color: '#234F9A',
    cursor: 'pointer',
    fontSize: 12,
    flexShrink: 0
  },
  footer: {
    display: 'flex',
    justifyContent: 'space-between',
    marginTop: 18,
    paddingTop: 14,
    borderTop: '1px solid #eee',
    fontSize: 11,
    color: '#78909c'
  }
};
