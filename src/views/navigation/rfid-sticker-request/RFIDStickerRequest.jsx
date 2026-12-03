import { useEffect, useState } from 'react';
import Card from 'react-bootstrap/Card';
import QRCode from 'qrcode';
import { connectRFIDReader, scanRFID, stopRFIDScan } from 'utils/rfidReader';

const API = 'http://localhost:5000';

const LABEL = {
  UNPAIRED: 'Pending',
  PRINTED: 'Printed',
  PROCESSED: 'Paired',
  COMPLETE: 'Complete'
};

const COLOR = {
  UNPAIRED: ['#fdecec', '#d32f2f'],
  PRINTED: ['#fff7d6', '#9a7600'],
  PROCESSED: ['#eaf0f7', '#234F9A'],
  COMPLETE: ['#e8f5e9', '#2e7d32']
};

const input = {
  height: 36, padding: '0 10px', border: '1px solid #dfe3e8',
  borderRadius: 7, fontSize: 11
};

const cell = {
  padding: '6px 4px', color: '#263238', fontSize: 10,
  textAlign: 'center', verticalAlign: 'middle',
  overflow: 'hidden', wordBreak: 'break-word'
};

const button = {
  border: 'none', background: '#f1f5f9', color: '#234F9A',
  borderRadius: 5, padding: '5px 8px', margin: '0 2px',
  fontSize: 9, cursor: 'pointer'
};

const blue = { ...button, background: '#234F9A', color: '#fff' };

const formatTime = value => value
  ? new Date(value).toLocaleString('id-ID', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    })
  : '-';

const isPrinted = row =>
  Boolean(row.printed_at) ||
  ['PRINTED', 'VERIFIED', 'COMPLETE', 'PROCESSED'].includes(row.process_status);

const isPaired = row =>
  Boolean(row.scanned_rfid || row.rfid) ||
  ['VERIFIED', 'COMPLETE', 'PROCESSED'].includes(row.process_status);

const isComplete = row =>
  Boolean(row.copied_at) || row.process_status === 'COMPLETE';

const Modal = ({ children }) => (
  <div style={{
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,.35)',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    zIndex: 9999, padding: 20
  }}>
    <div style={{
      width: 480, maxWidth: '90%', maxHeight: '80vh',
      background: '#fff', borderRadius: 10, padding: 20, overflow: 'hidden'
    }}>
      {children}
    </div>
  </div>
);

const modalButtons = {
  display: 'flex', justifyContent: 'flex-end', gap: 7, marginTop: 14
};

const cancel = {
  border: '1px solid #dfe3e8', background: '#fff',
  borderRadius: 6, padding: '7px 12px', fontSize: 11, cursor: 'pointer'
};

const detailRow = {
  display: 'flex', justifyContent: 'space-between', gap: 20,
  padding: '7px 0', borderBottom: '1px solid #eee', fontSize: 11
};

const empty = {
  textAlign: 'center', padding: 25, color: '#455A64'
};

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

  const fetchData = async () => {
    try {
      setLoading(true);
      await fetch(`${API}/api/rfid/sync`, { method: 'POST' });

      const res = await fetch(`${API}/api/sticker-request`);
      if (!res.ok) throw Error('Gagal mengambil data RFID Sticker');

      setData(await res.json());
      setLastReload(new Date());
    } catch (error) {
      console.error('Gagal mengambil data:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const requests = Object.values(data.reduce((acc, row) => {
    const key = `${row.doc_no}-${row.seq}`;

    if (!acc[key]) {
      acc[key] = {
        id: key,
        doc_no: row.doc_no,
        seq: row.seq,
        location: row.loct_name || row.loct,
        transporter: row.trnp,
        nopol: row.nopol,
        category: row.ktgr,
        required: Number(row.jml_tag) || 0,
        printed: 0,
        processed: 0,
        complete: 0,
        number_order: null,
        last_sync: null,
        rows: []
      };
    }

    const group = acc[key];
    group.rows.push(row);

    if (isPrinted(row)) group.printed++;
    if (isPaired(row)) group.processed++;
    if (isComplete(row)) group.complete++;

    if (row.number_order &&
      (!group.number_order || +row.number_order < +group.number_order)) {
      group.number_order = row.number_order;
    }

    if (row.last_synced_at &&
      (!group.last_sync || new Date(row.last_synced_at) > new Date(group.last_sync))) {
      group.last_sync = row.last_synced_at;
    }

    return acc;
  }, {}));

  requests.forEach(group => {
    group.status =
      group.required > 0 && group.complete >= group.required ? 'COMPLETE' :
      group.required > 0 && group.processed >= group.required ? 'PROCESSED' :
      group.required > 0 && group.printed >= group.required ? 'PRINTED' :
      'UNPAIRED';
  });

  const filtered = requests.filter(group => {
    const q = search.toLowerCase();
    const found = !q || group.rows.some(row =>
      Object.values(row).some(value =>
        String(value ?? '').toLowerCase().includes(q)
      )
    );

    return found &&
      (status === 'ALL' || group.status === status) &&
      (location === 'ALL' || group.location === location) &&
      (!date || String(group.rows[0]?.tgl || '').includes(date));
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

  const openScan = row => {
    if (!isPrinted(row) || isPaired(row)) return;
    setScanTarget(row);
    setScanResult('');
  };

  const startScan = async () => {
    try {
      await connectRFIDReader();
      setScanning(true);
      const rfid = await scanRFID();
      if (rfid) setScanResult(rfid);
    } catch (error) {
      alert(error.message || 'Gagal membaca RFID.');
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
    } catch (error) {
      alert(error.message);
    }
  };

  
const copyRFID = async row => {
  const rfid = row.scanned_rfid || row.rfid;
  if (!rfid) return alert('RFID belum discan.');

  try {
    // Salin RFID ke clipboard.
    await navigator.clipboard.writeText(rfid);

    // Jika sudah Complete, cukup salin tanpa update status lagi.
    if (isComplete(row)) {
      return;
    }

    // Update status hanya jika belum Complete.
    const res = await fetch(`${API}/api/sticker/copy`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: row.id })
    });

    const json = await res.json();
    if (!res.ok) {
      throw Error(json.message || 'Gagal memperbarui status RFID.');
    }

    await fetchData();
  } catch (error) {
    console.error('Copy RFID error:', error);
    alert(error.message || 'Gagal menyalin RFID.');
  }
};


  const print = async items => {
    const rows = items.flatMap(x => x.rows);
    if (!rows.length) return alert('Tidak ada data yang siap dicetak.');

    let win;

    try {
      const stickers = await Promise.all(rows.map(async r => {
        const nopol = String(r.nopol ?? '').trim().toUpperCase();
        console.log('NOPOL SUMBER:', JSON.stringify(nopol));

        if (!nopol) {
          throw Error(`Nopol kendaraan dengan ID ${r.id} kosong.`);
        }

        // Isi QR hanya teks nopol dari baris data kendaraan.
        const qr = await QRCode.toDataURL(nopol, {
          errorCorrectionLevel: 'M',
          type: 'image/png',
          width: 600,
          margin: 6,
          color: {
            dark: '#000000',
            light: '#FFFFFF'
          }
        });

        console.log('QR BERHASIL DIBUAT UNTUK:', nopol);
        console.log('Isi QR:', JSON.stringify(nopol));

        return `<div class="sticker">
          <img src="${qr}" alt="QR ${nopol}">
          <div class="circle">1 - 5</div>
          <div class="info">
            <b>${nopol}</b>
            <strong>${r.trnp || '-'}</strong>
          </div>
        </div>`;
      }));

      win = window.open('', '_blank', 'width=800,height=900');
      if (!win) return alert('Popup diblokir browser.');

      win.document.write(`
        <html>
          <head>
            <title>RFID Sticker</title>
            <style>
              @page{size:A4;margin:0}
              body{margin:30px;font-family:Arial}
              .sticker{
                width:720px;min-height:155px;margin:auto auto 28px;
                display:flex;align-items:center;gap:18px;
                page-break-inside:avoid
              }
              .sticker img {
                width: 160px;
                height: 160px;
                display: block;
                image-rendering: pixelated;
              }
              .circle{
                width:32px;height:32px;border:2px solid #222;
                border-radius:50%;display:flex;align-items:center;
                justify-content:center;font-size:10px;font-weight:bold;
                transform:translateY(-40px)
              }
              .info{text-align:center;min-width:350px}
              .info b{display:block;font-size:40px}
              .info strong{display:block;font-size:22px;margin:8px}
            </style>
          </head>
          <body>${stickers.join('')}</body>
        </html>
      `);

      win.document.close();

      // Tunggu semua QR selesai dimuat sebelum membuka dialog cetak.
      await Promise.all(
        [...win.document.images].map(img => img.decode())
      );

      win.onafterprint = async () => {
        try {
          const res = await fetch(`${API}/api/rfid/mark-printed`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ids: rows.map(r => r.id).filter(Boolean)
            })
          });

          if (!res.ok) throw Error('Gagal memperbarui status cetak.');

          setSelected(new Set());
          await fetchData();
        } catch (e) {
          alert(e.message);
        } finally {
          win.close();
        }
      };

      win.focus();
      win.print();

    } catch (e) {
      console.error('ERROR PRINT STICKER:', e);
      alert(e.message || 'Gagal membuat QR Code.');
      if (win && !win.closed) win.close();
    }
  };

  const columns = [
    'No', 'Document Number', 'Sequence', 'Location',
    'Transporter', 'Nopol', 'Category',
    'Required / Paired / Printed Tags',
    'Status', 'RFID', 'Last Sync', 'Action', 'Select'
  ];

  return (
    <div>
      <div style={{ fontSize: 14, color: '#455A64', marginBottom: 10 }}>
        Monitoring permintaan RFID Sticker
      </div>

      <Card style={{
        border: '1px solid #e1e5eb',
        borderRadius: 10,
        overflow: 'hidden'
      }}>
        <div style={{
          display: 'flex', gap: 8, padding: '12px 20px',
          flexWrap: 'wrap', alignItems: 'center'
        }}>
          <input
            placeholder="Search..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ ...input, width: 220 }}
          />

          <select value={status} onChange={e => setStatus(e.target.value)} style={input}>
            <option value="ALL">All Status</option>
            {Object.entries(LABEL).map(([key, value]) => (
              <option key={key} value={key}>{value}</option>
            ))}
          </select>

          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            style={input}
          />

          <select value={location} onChange={e => setLocation(e.target.value)} style={input}>
            <option value="ALL">All Location</option>
            {[...new Set(requests.map(x => x.location))]
              .filter(Boolean)
              .map(x => <option key={x}>{x}</option>)}
          </select>

          <button
            onClick={fetchData}
            disabled={loading}
            style={{ ...button, width: 34, height: 34, padding: 0 }}
            title="Reload"
          >
            <i className="ti ti-refresh" />
          </button>

          <span style={{ fontSize: 10, color: '#607d8b' }}>
            Last Reload: {lastReload ? formatTime(lastReload) : '-'}
          </span>

          {selected.size > 0 && (
            <button
              onClick={() => print(filtered.filter(x => selected.has(x.id)))}
              style={{ ...blue, marginLeft: 'auto' }}
            >
              <i className="ti ti-printer" /> Print Selected ({selected.size})
            </button>
          )}
        </div>

        <div style={{
          maxHeight: 'calc(100vh - 250px)',
          overflowY: 'auto',
          overflowX: 'auto'
        }}>
          <table style={{
            width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse'
          }}>
            <colgroup>
              {[3, 10, 5, 7, 8, 7, 6, 12, 8, 14, 7, 7, 6].map((w, i) => (
                <col key={i} style={{ width: `${w}%` }} />
              ))}
            </colgroup>

            <thead>
              <tr>
                {columns.map((title, i) => (
                  <th key={title} style={{
                    padding: '7px 3px',
                    background: '#eaf0f7',
                    color: '#263238',
                    textAlign: i === 1 ? 'left' : 'center',
                    fontSize: 10,
                    fontWeight: 600,
                    position: 'sticky',
                    top: 0,
                    zIndex: 5
                  }}>
                    {title === 'Select' ? (
                      <input
                        type="checkbox"
                        checked={filtered.length > 0 &&
                          filtered.every(x => selected.has(x.id))}
                        onChange={toggleAll}
                      />
                    ) : title}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr><td colSpan="13" style={empty}>Loading...</td></tr>
              ) : !filtered.length ? (
                <tr><td colSpan="13" style={empty}>Data tidak ditemukan</td></tr>
              ) : filtered.map((group, i) => (
                <tr key={group.id} style={{ borderBottom: '1px solid #eee' }}>
                  <td style={cell}>{i + 1}</td>
                  <td style={{ ...cell, textAlign: 'left' }}>{group.doc_no || '-'}</td>
                  <td style={cell}>{group.seq || '-'}</td>
                  <td style={cell}>{group.location || '-'}</td>
                  <td style={cell}>{group.rows[0]?.trnp || '-'}</td>
                  <td style={cell}>{group.rows[0]?.nopol || '-'}</td>
                  <td style={cell}>{group.category || '-'}</td>
                  <td style={cell}>
                    {group.required} / {group.processed} / {group.printed}
                  </td>

                  <td style={cell}>
                    <span style={{
                      padding: '4px 7px',
                      borderRadius: 12,
                      background: COLOR[group.status][0],
                      color: COLOR[group.status][1],
                      whiteSpace: 'nowrap'
                    }}>
                      {LABEL[group.status]}
                    </span>
                  </td>

                  <td style={cell}>
                    {group.rows.map(row => {
                      const rfid = row.scanned_rfid || row.rfid;
                      if (!rfid) return null;

                      return (
                        <div key={row.id} style={{
                          display: 'flex',
                          justifyContent: 'center',
                          alignItems: 'center',
                          gap: 2
                        }}>
                          <span style={{
                            textDecoration: isComplete(row) ? 'line-through' : 'none',
                            overflowWrap: 'anywhere'
                          }}>
                            {rfid}
                          </span>

                          
                        <button
                          onClick={() => copyRFID(row)}
                          style={{
                            ...button,
                            padding: '2px 4px',
                            fontSize: 8
                          }}
                          title={isComplete(row) ? 'RFID sudah dicopy' : 'Copy RFID'}
                        >
                          <i className="ti ti-copy" />
                        </button>
                      </div>
                      );
                    })}
                    {!group.rows.some(row => row.scanned_rfid || row.rfid) && '-'}
                  </td>

                  <td style={cell}>{formatTime(group.last_sync)}</td>

                  <td style={cell}>
                    <button
                      onClick={() => setDetail(group)}
                      style={button}
                      title="Detail"
                    >
                      <i className="ti ti-eye" />
                    </button>

                    {group.rows.map(row =>
                      isPrinted(row) && !isPaired(row) && (
                        <button
                          key={row.id}
                          onClick={() => openScan(row)}
                          style={blue}
                          title={`Scan ${row.nopol || ''}`}
                        >
                          Scan
                        </button>
                      )
                    )}
                  </td>

                  <td style={cell}>
                    <input
                      type="checkbox"
                      checked={selected.has(group.id)}
                      onChange={() => toggle(group.id)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {scanTarget && (
        <Modal>
          <h4>Scan RFID Sticker</h4>

          <div style={{
            background: '#f5f7fa', padding: 15,
            borderRadius: 8, textAlign: 'center'
          }}>
            <p style={{ fontSize: 12 }}>
              No Pol: <b>{scanTarget.nopol || '-'}</b>
            </p>
            <p style={{ fontSize: 12 }}>
              Transporter: <b>{scanTarget.trnp || '-'}</b>
            </p>
            <p style={{ fontSize: 12, overflowWrap: 'anywhere' }}>
              RFID: <b style={{ color: scanResult ? '#2e7d32' : '#78909c' }}>
                {scanResult || 'Belum terbaca'}
              </b>
            </p>
          </div>

          <div style={{ textAlign: 'center', padding: '20px 0' }}>
            {scanning && (
              <p style={{ fontSize: 11, color: '#234F9A' }}>
                Silakan tempelkan RFID...
              </p>
            )}

            <button
              onClick={scanning ? stopScan : startScan}
              style={{
                ...blue,
                background: scanning ? '#d32f2f' : '#234F9A'
              }}
            >
              {scanning ? 'Stop Scan' : scanResult ? 'Scan Ulang' : 'Start Scan'}
            </button>
          </div>

          <div style={modalButtons}>
            <button onClick={cancelScan} style={cancel}>Cancel</button>
            <button
              onClick={submitScan}
              disabled={!scanResult || scanning}
              style={{
                ...blue,
                background: scanResult && !scanning ? '#2e7d32' : '#b0bec5'
              }}
            >
              Submit
            </button>
          </div>
        </Modal>
      )}

      {detail && (
        <Modal>
          <h4>Detail Request</h4>

          <div style={{ maxHeight: '60vh', overflow: 'auto' }}>
            {detail.rows.map((row, i) => (
              <div key={row.id || i}>
                {Object.entries(row)
                  .filter(([key]) => key !== 'item_type')
                  .map(([key, value]) => (
                    <div key={key} style={detailRow}>
                      <b style={{ color: '#263238' }}>{key}</b>
                      <span style={{ color: '#263238' }}>{value ?? '-'}</span>
                    </div>
                  ))}
              </div>
            ))}
          </div>

          <div style={modalButtons}>
            <button onClick={() => setDetail(null)} style={cancel}>
              Close
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}