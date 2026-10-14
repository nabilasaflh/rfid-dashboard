import { useEffect, useState } from 'react';
import Card from 'react-bootstrap/Card';
import QRCode from 'qrcode';
import { connectRFIDReader, scanRFID, stopRFIDScan } from 'utils/rfidReader';

const API = 'http://localhost:5000';
const LABEL = {
  UNPAIRED: 'Unpaired',
  PRINTED: 'Printed',
  PROCESSED: 'Processed',
  COMPLETE: 'Complete'
};
const COLOR = {
  UNPAIRED: ['#fdecec', '#d32f2f'],
  PRINTED: ['#fff7d6', '#9a7600'],
  PROCESSED: ['#eaf0f7', '#234F9A'],
  COMPLETE: ['#e8f5e9', '#2e7d32']
};
const btn = {
  border: 0, borderRadius: 5, padding: '5px 7px',
  fontSize: 9, cursor: 'pointer',
  background: '#f1f5f9', color: '#234F9A'
};
const blue = { ...btn, background: '#234F9A', color: '#fff' };
const input = {
  height: 36, padding: '0 10px',
  border: '1px solid #dfe3e8', borderRadius: 7, fontSize: 11
};
const cell = {
  padding: '5px 3px', fontSize: 9, textAlign: 'center',
  verticalAlign: 'middle', overflow: 'hidden',
  wordBreak: 'break-word', overflowWrap: 'anywhere'
};
const Modal = ({ children }) => (
  <div style={{
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 9999, padding: 20
  }}>
    <div style={{
      width: 450, maxWidth: '90%', maxHeight: '80vh',
      background: '#fff', borderRadius: 10, padding: 20, overflow: 'auto'
    }}>{children}</div>
  </div>
);

export default function RFIDStickerRequest() {
  const [data, setData] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [location, setLocation] = useState('ALL');
  const [date, setDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(new Set());
  const [detail, setDetail] = useState(null);
  const [lastReload, setLastReload] = useState(null);
  const [scanTarget, setScanTarget] = useState(null);
  const [scanResult, setScanResult] = useState('');
  const [scanning, setScanning] = useState(false);
  const [copiedRFID, setCopiedRFID] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('copiedRFID') || '{}');
    } catch {
      return {};
    }
  });

  const fetchData = async () => {
    try {
      setLoading(true);
      await fetch(`${API}/api/rfid/sync`, { method: 'POST' });
      const res = await fetch(`${API}/api/sticker-request`);
      if (!res.ok) throw Error('Gagal mengambil data RFID Sticker');
      setData(await res.json());
      setLastReload(new Date());
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const requests = Object.values(data.reduce((a, row) => {
    const key = `${row.doc_no}-${row.seq}`;
    if (!a[key]) {
      a[key] = {
        id: key, doc_no: row.doc_no, seq: row.seq,
        location: row.loct_name || row.loct, category: row.ktgr,
        required: +row.jml_tag || 0, printed: 0, processed: 0,
        complete: 0, number_order: null, last_sync: null, rows: []
      };
    }

    const x = a[key];
    x.rows.push(row);

    if (row.printed_at ||
      ['PRINTED', 'VERIFIED', 'COMPLETE'].includes(row.process_status)) {
      x.printed++;
    }
    if (row.scanned_rfid ||
      ['VERIFIED', 'COMPLETE'].includes(row.process_status)) {
      x.processed++;
    }
    if (row.scanned_rfid &&
      (copiedRFID[row.scanned_rfid] || row.process_status === 'COMPLETE')) {
      x.complete++;
    }
    if (row.number_order &&
      (!x.number_order || +row.number_order < +x.number_order)) {
      x.number_order = row.number_order;
    }
    if (row.last_synced_at &&
      (!x.last_sync || new Date(row.last_synced_at) > new Date(x.last_sync))) {
      x.last_sync = row.last_synced_at;
    }
    return a;
  }, {}));

  requests.forEach(x => {
    x.status = !x.printed ? 'UNPAIRED'
      : x.processed < x.required ? 'PRINTED'
      : x.complete < x.required ? 'PROCESSED'
      : 'COMPLETE';
  });

  const filtered = requests.filter(x => {
    const q = search.toLowerCase();
    const found = !q || x.rows.some(r =>
      Object.values(r).some(v =>
        String(v ?? '').toLowerCase().includes(q)
      )
    );
    return found &&
      (status === 'ALL' || x.status === status) &&
      (location === 'ALL' || x.location === location) &&
      (!date || String(x.rows[0]?.tgl || '').includes(date));
  });

  const toggle = id => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };

  const toggleAll = () => {
    const all = filtered.length && filtered.every(x => selected.has(x.id));
    setSelected(all ? new Set() : new Set(filtered.map(x => x.id)));
  };

  const openScan = x => {
    if (x.status !== 'PRINTED') return;
    if (!x.rows?.length) return alert('Data kendaraan tidak ditemukan.');
    setScanTarget(x.rows[0]);
    setScanResult('');
  };

  // Koneksi dilakukan dari klik pengguna agar izin port bisa diminta browser.
  const startScan = async () => {
    try {
      await connectRFIDReader();
      setScanning(true);
      const rfid = await scanRFID();
      if (rfid) setScanResult(rfid);
    } catch (e) {
      alert(e.message || 'Gagal membaca RFID.');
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
  }
};
  
const cancelScan = async () => {
  await stopScan();
  setScanTarget(null);
  setScanResult('');
};

  const submitScan = async () => {
    if (!scanTarget || !scanResult) return alert('RFID belum terbaca.');

    try {
      let res = await fetch(`${API}/api/sticker/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: scanTarget.id, rfid: scanResult })
      });
      let json = await res.json();
      if (!res.ok) throw Error(json.message || 'Gagal menyimpan RFID.');

      res = await fetch(`${API}/api/sticker/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: scanTarget.id })
      });
      json = await res.json();
      if (!res.ok) throw Error(json.message || 'Gagal submit RFID.');

      alert('RFID berhasil diproses.');
      setScanTarget(null);
      setScanResult('');
      await fetchData();
    } catch (e) {
      alert(e.message);
    }
  };

  const copyRFID = async row => {
    const rfid = row.scanned_rfid;
    if (!rfid) return alert('RFID belum discan.');

    try {
      await navigator.clipboard.writeText(rfid);
      const res = await fetch(`${API}/api/sticker/copy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: row.id })
      });
      const json = await res.json();
      if (!res.ok) throw Error(json.message || 'Gagal copy RFID.');

      const next = { ...copiedRFID, [rfid]: true };
      setCopiedRFID(next);
      localStorage.setItem('copiedRFID', JSON.stringify(next));
      await fetchData();
    } catch (e) {
      alert(e.message);
    }
  };

  const print = async items => {
    const rows = items.flatMap(x => x.rows);
    if (!rows.length) return alert('Tidak ada data yang siap dicetak.');

    const win = window.open('', '_blank', 'width=800,height=900');
    if (!win) return alert('Popup diblokir browser.');

    const stickers = await Promise.all(rows.map(async r => {
      const qr = await QRCode.toDataURL(
        `No Pol: ${r.nopol || '-'}\nTransporter: ${r.trnp || '-'}`,
        { width: 220, margin: 4 }
      );
      return `
        <div class="sticker">
          <img src="${qr}">
          <div class="circle">1 - 5</div>
          <div class="info">
            <b>${r.nopol || '-'}</b>
            <strong>${r.trnp || '-'}</strong>
          </div>
        </div>`;
    }));

    win.document.write(`
      <html><head><title>RFID Sticker</title>
      <style>
        @page{size:A4;margin:0}
        body{margin:30px;font-family:Arial}
        .sticker{width:720px;min-height:155px;margin:auto auto 28px;
          display:flex;align-items:center;gap:18px;page-break-inside:avoid}
        .sticker img{width:125px;height:125px}
        .circle{width:32px;height:32px;border:2px solid #222;
          border-radius:50%;display:flex;align-items:center;
          justify-content:center;font-size:10px;font-weight:bold;
          transform:translateY(-40px)}
        .info{text-align:center;min-width:350px}
        .info b{display:block;font-size:40px}
        .info strong{display:block;font-size:22px;margin:8px}
      </style></head><body>${stickers.join('')}</body></html>
    `);

    win.document.close();
    win.onload = () => {
      win.focus();
      win.print();
    };
    win.onafterprint = async () => {
      await fetch(`${API}/api/rfid/mark-printed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: rows.map(r => r.id).filter(Boolean) })
      });
      setSelected(new Set());
      await fetchData();
      win.close();
    };
  };

  const columns = [
    'No', 'Document Number', 'Sequence', 'Location', 'Category',
    'Required Tags', 'Printed Tags', 'Processed Tags', 'Status',
    'Nomor Urut', 'RFID', 'Last Sync', 'Action', 'Select'
  ];

  return (
    <div>
      <div style={{ fontSize: 14, color: '#455A64', marginBottom: 10 }}>
        Monitoring permintaan RFID Sticker
      </div>

      <Card style={{ border: '1px solid #e1e5eb', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{
          display: 'flex', gap: 8, padding: '12px 20px',
          flexWrap: 'wrap', alignItems: 'center'
        }}>
          <input placeholder="Search..." value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ ...input, width: 220 }} />

          <select value={status} onChange={e => setStatus(e.target.value)} style={input}>
            <option value="ALL">All Status</option>
            {Object.entries(LABEL).map(([k, v]) =>
              <option key={k} value={k}>{v}</option>
            )}
          </select>

          <input type="date" value={date}
            onChange={e => setDate(e.target.value)} style={input} />

          <select value={location} onChange={e => setLocation(e.target.value)} style={input}>
            <option value="ALL">All Location</option>
            {[...new Set(requests.map(x => x.location))]
              .filter(Boolean).map(x => <option key={x}>{x}</option>)}
          </select>

          <button onClick={fetchData} disabled={loading}
            style={{ ...btn, width: 34, height: 34, padding: 0 }}>
            <i className="ti ti-refresh" />
          </button>

          {lastReload && (
            <span style={{ fontSize: 10, color: '#607d8b' }}>
              {lastReload.toLocaleString('id-ID')}
            </span>
          )}

          {selected.size > 0 && (
            <button onClick={() => print(filtered.filter(x => selected.has(x.id)))}
              style={{ ...blue, marginLeft: 'auto' }}>
              <i className="ti ti-printer" /> Print Selected ({selected.size})
            </button>
          )}
        </div>

        <div style={{ maxHeight: 'calc(100vh - 250px)', overflow: 'auto' }}>
          <table style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse' }}>
            <colgroup>
              {[3, 10, 5, 7, 6, 6, 6, 7, 8, 6, 12, 7, 11, 6].map((w, i) =>
                <col key={i} style={{ width: `${w}%` }} />
              )}
            </colgroup>
            <thead>
              <tr>
                {columns.map((title, i) => (
                  <th key={title} style={{
                    padding: '7px 3px', background: '#eaf0f7',
                    color: '#263238', textAlign: i === 1 ? 'left' : 'center',
                    fontSize: 9, fontWeight: 600, position: 'sticky',
                    top: 0, zIndex: 5, wordBreak: 'break-word'
                  }}>
                    {title === 'Select'
                      ? <input type="checkbox"
                          checked={filtered.length > 0 && filtered.every(x => selected.has(x.id))}
                          onChange={toggleAll} />
                      : title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan="14" style={{ ...cell, padding: 25 }}>Loading...</td></tr>
              ) : !filtered.length ? (
                <tr><td colSpan="14" style={{ ...cell, padding: 25 }}>Data tidak ditemukan</td></tr>
              ) : filtered.map((x, i) => (
                <tr key={x.id} style={{ borderBottom: '1px solid #eee' }}>
                  <td style={cell}>{i + 1}</td>
                  <td style={{ ...cell, textAlign: 'left' }}>{x.doc_no || '-'}</td>
                  <td style={cell}>{x.seq || '-'}</td>
                  <td style={cell}>{x.location || '-'}</td>
                  <td style={cell}>{x.category || '-'}</td>
                  <td style={cell}>{x.required}</td>
                  <td style={cell}>{x.printed}</td>
                  <td style={cell}>{x.processed}</td>
                  <td style={cell}>
                    <span style={{
                      padding: '3px 5px', borderRadius: 12,
                      background: COLOR[x.status][0], color: COLOR[x.status][1]
                    }}>{LABEL[x.status]}</span>
                  </td>
                  <td style={cell}>{x.number_order || '-'}</td>
                  <td style={cell}>
                    {x.rows.map(row => {
                      const rfid = row.scanned_rfid;
                      if (!rfid) return null;
                      return (
                        <div key={row.id} style={{
                          display: 'flex', justifyContent: 'center',
                          alignItems: 'center', gap: 2, flexWrap: 'wrap'
                        }}>
                          <span style={{
                            textDecoration: copiedRFID[rfid] ? 'line-through' : 'none',
                            overflowWrap: 'anywhere'
                          }}>{rfid}</span>
                          <button onClick={() => copyRFID(row)}
                            style={{ ...btn, padding: '2px 3px', flexShrink: 0 }}>
                            <i className="ti ti-copy" />
                          </button>
                        </div>
                      );
                    })}
                    {!x.rows.some(r => r.scanned_rfid) && '-'}
                  </td>
                  <td style={cell}>
                    {x.last_sync ? new Date(x.last_sync).toLocaleString('id-ID') : '-'}
                  </td>
                  <td style={cell}>
                    <div style={{
                      display: 'flex', justifyContent: 'center',
                      alignItems: 'center', gap: 3, flexWrap: 'wrap'
                    }}>
                      <button onClick={() => setDetail(x)} style={btn}>
                        <i className="ti ti-eye" />
                      </button>
                      {x.status === 'PRINTED' && (
                        <button onClick={() => openScan(x)}
                          style={{ ...blue, padding: '5px 6px', fontSize: 8 }}>
                          Scan RFID
                        </button>
                      )}
                    </div>
                  </td>
                  <td style={cell}>
                    <input type="checkbox" checked={selected.has(x.id)}
                      onChange={() => toggle(x.id)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {scanTarget && (
        <Modal>
          <h4 style={{ marginTop: 0 }}>Scan RFID Sticker</h4>
          <div style={{ background: '#f5f7fa', padding: 14, borderRadius: 8 }}>
            <p><b>No Pol:</b> {scanTarget.nopol || '-'}</p>
            <p><b>Transporter:</b> {scanTarget.trnp || '-'}</p>
            <p><b>RFID:</b>{' '}
              <span style={{
                color: scanResult ? '#2e7d32' : '#78909c',
                fontWeight: 'bold', overflowWrap: 'anywhere'
              }}>{scanResult || 'Belum terbaca'}</span>
            </p>
          </div>

          <div style={{ textAlign: 'center', padding: '20px 0' }}>
            {scanning && <p style={{ color: '#234F9A' }}>Silakan tempelkan RFID...</p>}
            <button onClick={scanning ? stopScan : startScan}
              style={{ ...blue, background: scanning ? '#d32f2f' : '#234F9A' }}>
              {scanning ? 'Stop Scan' : scanResult ? 'Scan Ulang' : 'Start Scan'}
            </button>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 7 }}>
            <button onClick={cancelScan} style={btn}>Cancel</button>
            <button onClick={submitScan} disabled={!scanResult || scanning}
              style={{
                ...blue,
                background: scanResult && !scanning ? '#2e7d32' : '#b0bec5'
              }}>
              Submit
            </button>
          </div>
        </Modal>
      )}

      {detail && (
        <Modal>
          <h4 style={{ marginTop: 0 }}>Detail Request</h4>
          <div style={{ maxHeight: '60vh', overflow: 'auto' }}>
            {detail.rows.map((row, i) => (
              <div key={i}>
                {Object.entries(row).filter(([key]) => key !== 'item_type')
                  .map(([key, value]) => (
                    <div key={key} style={{
                      display: 'flex', justifyContent: 'space-between',
                      gap: 15, padding: '7px 0',
                      borderBottom: '1px solid #eee', fontSize: 11
                    }}>
                      <b>{key}</b><span>{value ?? '-'}</span>
                    </div>
                  ))}
              </div>
            ))}
          </div>
          <div style={{ textAlign: 'right', marginTop: 14 }}>
            <button onClick={() => setDetail(null)} style={btn}>Close</button>
          </div>
        </Modal>
      )}
    </div>
  );
}