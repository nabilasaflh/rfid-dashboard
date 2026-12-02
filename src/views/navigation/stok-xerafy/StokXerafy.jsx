import { useEffect, useState } from 'react';

const API = 'http://localhost:5000';

const formatDate = value =>
  value ? new Date(value).toLocaleString('id-ID', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  }) : '-';

const getStatus = item =>
  String(item.status || 'AVAILABLE').toUpperCase() === 'USED'
    ? 'USED' : 'AVAILABLE';

const statusStyle = status => ({
  padding: '5px 10px',
  borderRadius: 5,
  fontSize: 10,
  fontWeight: 600,
  color: status === 'USED' ? '#c62828' : '#2e7d32',
  background: status === 'USED' ? '#ffebee' : '#e8f5e9'
});

export default function StokXerafy() {
  const [stok, setStok] = useState(0);
  const [pendingStock, setPendingStock] = useState(null);
  const [input, setInput] = useState('');
  const [start, setStart] = useState('');
  const [data, setData] = useState([]);
  const [editedNumbers, setEditedNumbers] = useState({});
  const [editMode, setEditMode] = useState(false);
  const [updated, setUpdated] = useState(null);
  const [reload, setReload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [updating, setUpdating] = useState(false);

  const displayedStock = pendingStock ?? stok;
  const hasChanges = pendingStock !== null && pendingStock !== stok;

  const used = data.filter(item => getStatus(item) === 'USED').length;
  const availableTags = data.length - used;

  // Ambil data.
  const fetchData = async () => {
    try {
      setLoading(true);

      const [a, b, c] = await Promise.all([
        fetch(`${API}/api/stok-xerafy`),
        fetch(`${API}/api/xerafy-config`),
        fetch(`${API}/api/scan-xerafy`)
      ]);

      if (!a.ok || !b.ok || !c.ok) {
        throw new Error('Gagal mengambil data Xerafy.');
      }

      const [stock, config, rows] = await Promise.all([
        a.json(), b.json(), c.json()
      ]);

      setStok(Number(stock.jumlah_stok) || 0);
      setPendingStock(null);
      setUpdated(stock.updated_at);
      setStart(config.start_number ?? '');
      setData(Array.isArray(rows) ? rows : []);
      setReload(new Date());
    } catch (error) {
      console.error(error);
      alert(error.message || 'Gagal mengambil data.');
    } finally {
      setLoading(false);
    }
  };

  // Ubah angka stok sementara.
  const adjustStock = amount => {
    setPendingStock(current => {
      const currentValue = current ?? stok;
      return Math.max(0, currentValue + amount);
    });
  };

  // Simpan perubahan tombol + dan -.
  const saveAdjustment = async () => {
    if (!hasChanges) return;

    const difference = displayedStock - stok;
    const action = difference > 0 ? 'add' : 'subtract';

    try {
      setUpdating(true);

      const res = await fetch(`${API}/api/stok-xerafy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          amount: Math.abs(difference)
        })
      });

      const result = await res.json();
      if (!res.ok) throw new Error(result.message);

      await fetchData();
    } catch (error) {
      alert(error.message || 'Gagal menyimpan perubahan stok.');
    } finally {
      setUpdating(false);
    }
  };

  // Update stok sesuai angka manual.
  const manualUpdate = async () => {
    if (input.trim() === '' || !Number.isInteger(Number(input)) || Number(input) < 0) {
      return alert('Masukkan jumlah stok yang valid.');
    }

    if (!window.confirm(`Ubah total stok menjadi ${input} unit?`)) return;

    try {
      setUpdating(true);

      const res = await fetch(`${API}/api/stok-xerafy`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set',
          amount: Number(input)
        })
      });

      const result = await res.json();
      if (!res.ok) throw new Error(result.message);

      setInput('');
      await fetchData();
    } catch (error) {
      alert(error.message || 'Gagal memperbarui stok.');
    } finally {
      setUpdating(false);
    }
  };

  // Simpan nomor awal.
  const saveStart = async () => {
    const number = Number(start);

    if (!Number.isInteger(number) || number <= 0) {
      return alert('Nomor awal tidak valid.');
    }

    try {
      const res = await fetch(`${API}/api/xerafy-config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ start_number: number })
      });

      const result = await res.json();
      if (!res.ok) throw new Error(result.message);

      await fetchData();
      alert('Nomor awal berhasil diperbarui.');
    } catch (error) {
      alert(error.message || 'Gagal menyimpan nomor awal.');
    }
  };

  // Edit nomor urut.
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
        const number = Number(editedNumbers[item.id] ?? item.number_order);
        if (number === Number(item.number_order)) continue;

        const res = await fetch(`${API}/api/stok-xerafy/${item.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ number_order: number })
        });

        const result = await res.json();
        if (!res.ok) throw new Error(result.message);
      }

      setEditMode(false);
      setEditedNumbers({});
      await fetchData();
      alert('Nomor urut berhasil diperbarui.');
    } catch (error) {
      alert(error.message || 'Gagal memperbarui nomor urut.');
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  return (
    <div>
      <div style={s.pageTitle}>Kelola jumlah stok dan nomor urut Xerafy</div>

      <div style={s.reload}>
        <span>Last Reload: {formatDate(reload)}</span>
        <button
          onClick={fetchData}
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
        <div style={s.cards}>

          {/* STOK TERSEDIA */}
          <div style={{ ...s.box, background: '#f8fafc' }}>
            <div style={s.cardContent}>
              <div style={s.iconBox}>
                <i className="ti ti-tag" />
              </div>
              <div>
                <div style={s.label}>Stok Tersedia</div>
                <div style={s.stockNumber}>{displayedStock}</div>
              </div>
            </div>

            <div style={s.stockFooter}>
              <span style={s.description}>Unit Xerafy</span>

              <div style={s.adjustControls}>
                <button
                  title="Kurangi stok"
                  disabled={updating || displayedStock <= 0}
                  onClick={() => adjustStock(-1)}
                  style={s.adjustButton}
                >
                  <i className="ti ti-minus" />
                </button>

                <button
                  title="Tambah stok"
                  disabled={updating}
                  onClick={() => adjustStock(1)}
                  style={s.adjustButton}
                >
                  <i className="ti ti-plus" />
                </button>

                <button
                  title="Simpan perubahan"
                  disabled={updating || !hasChanges}
                  onClick={saveAdjustment}
                  style={{
                    ...s.checkButton,
                    opacity: hasChanges ? 1 : 0.4,
                    cursor: hasChanges ? 'pointer' : 'default'
                  }}
                >
                  <i className="ti ti-check" />
                </button>
              </div>
            </div>
          </div>

          {/* UPDATE STOK MANUAL */}
          <div style={s.box}>
            <b style={s.cardTitle}>Update Stok</b>
            <div style={s.description}>Masukkan jumlah stok fisik Xerafy</div>

            <div style={s.inputGroup}>
              <input
                type="number"
                min="0"
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Jumlah stok"
                style={s.input}
                disabled={updating}
              />
              <button
                onClick={manualUpdate}
                disabled={updating}
                style={s.primaryButton}
              >
                {updating ? '...' : 'Update'}
              </button>
            </div>

            <div style={s.description}>
              Catatan stok sistem: {stok}
            </div>
          </div>

          {/* NOMOR URUT */}
          <div style={s.box}>
            <b style={s.cardTitle}>Nomor Urut</b>
            <div style={s.description}>Tentukan nomor awal Xerafy</div>

            <div style={s.inputGroup}>
              <input
                type="number"
                min="1"
                value={start}
                onChange={e => setStart(e.target.value)}
                placeholder="Nomor awal"
                style={s.input}
              />
              <button onClick={saveStart} style={s.primaryButton}>
                Simpan
              </button>
            </div>
          </div>
        </div>

        {/* TABEL XERAFY */}
        <div style={{ marginTop: 22 }}>
          <div style={s.tableHeader}>
            <div style={s.tableTitle}>Data Xerafy</div>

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
              <thead>
                <tr style={{ background: '#eaf0f7' }}>
                  {[
                    'Nomor Urut', 'RFID Sementara',
                    'Tanggal Masuk', 'Tanggal Keluar', 'Status'
                  ].map(title => (
                    <th key={title} style={s.th}>{title}</th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {data.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={s.empty}>
                      {loading ? 'Memuat data...' : 'Belum ada Xerafy.'}
                    </td>
                  </tr>
                ) : data.map(item => {
                  const status = getStatus(item);

                  return (
                    <tr key={item.id} style={s.row}>
                      <td style={s.td}>
                        {editMode ? (
                          <input
                            type="number"
                            min="1"
                            value={editedNumbers[item.id] ?? item.number_order ?? ''}
                            onChange={e => setEditedNumbers(prev => ({
                              ...prev, [item.id]: e.target.value
                            }))}
                            style={s.numberInput}
                          />
                        ) : item.number_order ?? '-'}
                      </td>
                      <td style={s.td}>{item.rfid || '-'}</td>
                      <td style={s.td}>{formatDate(item.scanned_at)}</td>
                      <td style={s.td}>{formatDate(item.tanggal_keluar)}</td>
                      <td style={s.td}>
                        <span style={statusStyle(status)}>
                          {status === 'USED' ? 'Terpakai' : 'Tersedia'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div style={s.statusSummary}>
            <span>Total RFID Discan: <b>{data.length}</b></span>
            <span>Terpakai: <b style={{ color: '#c62828' }}>{used}</b></span>
            <span>Belum Dipair: <b style={{ color: '#2e7d32' }}>{availableTags}</b></span>
          </div>
        </div>

        <div style={s.footer}>
          <span>Terakhir diperbarui</span>
          <span style={{ color: '#263238' }}>{formatDate(updated)}</span>
        </div>
      </div>
    </div>
  );
}

const s = {
  pageTitle: { fontSize: 14, color: '#455A64', marginBottom: 10 },
  reload: {
    display: 'flex', justifyContent: 'flex-end', alignItems: 'center',
    gap: 10, marginBottom: 15, fontSize: 11, color: '#78909c'
  },
  reloadButton: {
    width: 34, height: 34, border: '1px solid #dfe5eb',
    borderRadius: 5, background: '#fff', color: '#234F9A', cursor: 'pointer'
  },
  card: {
    background: '#fff', border: '1px solid #e8edf2',
    borderRadius: 8, padding: 22, boxShadow: '0 3px 12px rgba(0,0,0,.07)'
  },
  cards: {
    display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    gap: 18
  },
  box: {
    minWidth: 0, padding: 20, border: '1px solid #e8edf2',
    borderRadius: 8, boxShadow: '0 2px 8px rgba(0,0,0,.05)'
  },
  cardContent: { display: 'flex', alignItems: 'center', gap: 14 },
  iconBox: {
    width: 56, height: 56, flexShrink: 0, display: 'flex',
    alignItems: 'center', justifyContent: 'center', borderRadius: 9,
    background: '#eaf0f7', color: '#234F9A', fontSize: 24
  },
  label: { fontSize: 12, color: '#78909c' },
  stockNumber: { fontSize: 34, fontWeight: 600, color: '#263238' },
  stockFooter: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    gap: 8, marginTop: 14
  },
  description: { fontSize: 11, color: '#78909c', margin: '10px 0 14px' },
  adjustControls: { display: 'flex', alignItems: 'center', gap: 6 },
  adjustButton: {
    width: 23, height: 23, padding: 0, border: '1px solid #e1e5e9',
    borderRadius: '50%', background: '#f1f3f5', color: '#7b8794',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 10, cursor: 'pointer'
  },
  checkButton: {
    width: 23, height: 23, padding: 0, border: 'none',
    borderRadius: '50%', background: '#234F9A', color: '#fff',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    fontSize: 11
  },
  cardTitle: { fontSize: 13, color: '#263238' },
  inputGroup: { display: 'flex', alignItems: 'center', gap: 8 },
  input: {
    width: '100%', minWidth: 0, boxSizing: 'border-box', height: 38,
    padding: '0 10px', border: '1px solid #dfe5eb',
    borderRadius: 5, fontSize: 12
  },
  primaryButton: {
    border: 'none', background: '#234F9A', color: '#fff',
    borderRadius: 5, padding: '8px 12px', fontSize: 10,
    cursor: 'pointer', whiteSpace: 'nowrap'
  },
  cancelButton: {
    border: '1px solid #dfe5eb', background: '#fff',
    borderRadius: 5, padding: '8px 12px', fontSize: 10, cursor: 'pointer'
  },
  tableHeader: {
    display: 'flex', justifyContent: 'space-between',
    alignItems: 'center', gap: 10, marginBottom: 10
  },
  tableTitle: { fontSize: 13, fontWeight: 600, color: '#263238' },
  tableWrap: { border: '1px solid #e8edf2', borderRadius: 6, overflowX: 'auto' },
  table: { width: '100%', minWidth: 760, tableLayout: 'fixed', borderCollapse: 'collapse' },
  th: { padding: 10, fontSize: 11, color: '#263238', textAlign: 'center', fontWeight: 600 },
  td: {
    padding: '9px 6px', textAlign: 'center', fontSize: 11,
    color: '#263238', verticalAlign: 'middle', overflowWrap: 'anywhere'
  },
  row: { borderBottom: '1px solid #eee' },
  empty: { padding: 20, textAlign: 'center', fontSize: 11, color: '#78909c' },
  numberInput: {
    width: 75, height: 30, border: '1px solid #dfe3e8',
    borderRadius: 5, textAlign: 'center', fontSize: 11
  },
  statusSummary: {
    display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end',
    gap: 20, marginTop: 12, fontSize: 11, color: '#78909c'
  },
  footer: {
    display: 'flex', justifyContent: 'space-between', marginTop: 18,
    paddingTop: 14, borderTop: '1px solid #eee',
    fontSize: 11, color: '#78909c'
  }
};