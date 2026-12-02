import { useEffect, useState } from 'react';
import Card from 'react-bootstrap/Card';
import QRCode from 'qrcode';

const API = 'http://localhost:5000';

const LABEL = {
  UNPAIRED: 'Unpaired',
  PARTIALLY_PAIRED: 'Partially Paired',
  PAIRED: 'Paired',
  PARTIALLY_PRINTED: 'Partially Printed',
  PRINTED: 'Printed',
  COMPLETE: 'Complete'
};

const ACTIVE = Object.keys(LABEL).slice(0, 5);

const COLOR = {
  UNPAIRED: ['#fdecec', '#d32f2f'],
  PARTIALLY_PAIRED: ['#fff4e5', '#e65100'],
  PAIRED: ['#eaf0f7', '#234F9A'],
  PARTIALLY_PRINTED: ['#f3e8ff', '#7b1fa2'],
  PRINTED: ['#fff7d6', '#9a7600'],
  COMPLETE: ['#e8f5e9', '#2e7d32']
};

const input = {
  height: 36,
  padding: '0 10px',
  border: '1px solid #dfe3e8',
  borderRadius: 7,
  fontSize: 11
};

const cell = {
  padding: '6px 4px',
  color: '#263238',
  fontSize: 10,
  textAlign: 'center',
  verticalAlign: 'middle',
  overflow: 'hidden',
  wordBreak: 'break-word'
};

const button = {
  border: 'none',
  background: '#f1f5f9',
  color: '#234F9A',
  borderRadius: 5,
  padding: '5px 8px',
  margin: '0 2px',
  fontSize: 9,
  cursor: 'pointer'
};

const blue = { ...button, background: '#234F9A', color: '#fff' };

const formatTime = v => v ? new Date(v).toLocaleString('id-ID', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
}) : '-';

const getFinalRFID = item =>
  item.final_rfid || item.rfid_final || item.finalRFID || '';

const getDisplayRFID = item =>
  getFinalRFID(item) || item.rfid || '-';

const Modal = ({ children }) => (
  <div style={{
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,.35)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
    padding: 20
  }}>
    <div style={{
      width: 480,
      maxWidth: '90%',
      maxHeight: '80vh',
      background: '#fff',
      borderRadius: 10,
      padding: 20,
      overflow: 'hidden'
    }}>
      {children}
    </div>
  </div>
);

const modalButtons = {
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 7,
  marginTop: 14
};

const cancel = {
  border: '1px solid #dfe3e8',
  background: '#fff',
  borderRadius: 6,
  padding: '7px 12px',
  fontSize: 11,
  cursor: 'pointer'
};

const detailRow = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 20,
  padding: '7px 0',
  borderBottom: '1px solid #eee',
  fontSize: 11
};

const empty = {
  textAlign: 'center',
  padding: 25,
  color: '#455A64'
};

export default function RFIDTagRequest() {
  const [data, setData] = useState([]);
  const [stockTags, setStockTags] = useState([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [location, setLocation] = useState('ALL');
  const [date, setDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(new Set());
  const [detail, setDetail] = useState(null);
  const [pairing, setPairing] = useState(null);
  const [checking, setChecking] = useState(null);
  const [lastReload, setLastReload] = useState(null);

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

      await fetch(`${API}/api/rfid/sync`, {
        method: 'POST'
      });

      const res = await fetch(`${API}/api/xerafy-request`);

      if (!res.ok) {
        throw new Error('Gagal mengambil data Xerafy');
      }

      const result = await res.json();
      setData(result);

      // Ambil status stok Xerafy agar pairing lama yang sudah berstatus USED
      // tetap terbaca pada halaman Tag Request.
      const stockRes = await fetch(`${API}/api/scan-xerafy`);

      if (stockRes.ok) {
        const stockResult = await stockRes.json();
        setStockTags(Array.isArray(stockResult) ? stockResult : []);
      }
    } catch (error) {
      console.error('Gagal mengambil data:', error);
    } finally {
      setLoading(false);

      setLastReload(
        new Date().toLocaleString('id-ID', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        })
      );
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const copyRFID = async (vehicleId, rfid) => {
    if (!rfid) return;

    try {
      await navigator.clipboard.writeText(rfid);

      const res = await fetch(`${API}/api/rfid/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicle_id: vehicleId,
          rfid
        })
      });

      const json = await res.json();

      if (!res.ok) {
        throw Error(json.message || 'Gagal memverifikasi RFID');
      }

      await fetchData();
    } catch (error) {
      alert(error.message);
    }
  };

  const requests = Object.values(data.reduce((a, row) => {
    const key = `${row.doc_no}-${row.seq}`;

    if (!a[key]) {
      let pairedRFIDs = row.paired_rfids || [];

      if (typeof pairedRFIDs === 'string') {
        try {
          pairedRFIDs = JSON.parse(pairedRFIDs);
        } catch {
          pairedRFIDs = [];
        }
      }

      a[key] = {
        id: key,
        doc_no: row.doc_no,
        seq: row.seq,
        location: row.loct_name || row.loct,
        transporter: row.trnp,
        nopol: row.nopol,
        category: row.ktgr,
        required: Number(row.jml_tag) || 0,
        paired: Number(row.paired_count) || 0,
        printed: Number(row.printed_count) || 0,
        verified: Number(row.copied_count) || 0,
        paired_rfids: pairedRFIDs,
        number_order: row.number_order,
        last_sync: row.last_synced_at,
        rows: []
      };
    }

    a[key].rows.push(row);

    return a;
  }, {}));

  requests.forEach(x => {
    x.status =
      x.paired === 0 ? 'UNPAIRED' :
      x.paired < x.required ? 'PARTIALLY_PAIRED' :
      x.printed === 0 ? 'PAIRED' :
      x.printed < x.paired ? 'PARTIALLY_PRINTED' :
      x.verified < x.paired ? 'PRINTED' :
      'COMPLETE';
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

    setSelected(
      all ? new Set() : new Set(filtered.map(x => x.id))
    );
  };

  // Ambil Xerafy yang belum dipasangkan.
  const openPairing = async x => {
    try {
      const res = await fetch(`${API}/api/scan-xerafy`);

      if (!res.ok) {
        throw new Error('Gagal mengambil data Xerafy yang tersedia');
      }

      const xerafyData = await res.json();

      const available = xerafyData
        .filter(item => item.status === 'AVAILABLE')
        .sort((a, b) =>
          Number(a.number_order) - Number(b.number_order)
        );

      if (!available.length) {
        alert('Tidak ada Xerafy yang belum dipasangkan.');
        return;
      }

      const xerafy = available[0];

      setPairing({
        ...x,
        next_number_order: xerafy.number_order,
        xerafy_rfid: xerafy.rfid,
        display_rfid: getDisplayRFID(xerafy)
      });
    } catch (error) {
      alert(error.message);
    }
  };

  const pair = async () => {
    try {
      const res = await fetch(`${API}/api/rfid/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicle_id: pairing.rows[0].id,
          doc_no: pairing.doc_no,
          xerafy_rfid: pairing.xerafy_rfid
        })
      });

      const json = await res.json();

      if (!res.ok) {
        throw Error(json.message || 'Pair gagal');
      }

      alert(
        `RFID nomor urut ${pairing.next_number_order} berhasil dipasangkan.`
      );

      setPairing(null);
      await fetchData();
    } catch (e) {
      alert(e.message);
    }
  };

  const verify = async () => {
    setChecking(null);
    await fetchData();
  };

  const print = async items => {
    // Hanya RFID yang sudah dipair dan belum dicetak.
    const tags = items.flatMap(x =>
      x.paired_rfids
        .filter(tag => !tag.printed)
        .map(tag => ({
          ...tag,
          vehicle: x.rows[0]
        }))
    );

    if (!tags.length) {
      return alert('Tidak ada RFID yang siap dicetak.');
    }

    const win = window.open('', '_blank', 'width=800,height=900');

    if (!win) {
      return alert('Popup diblokir browser.');
    }

    const printed = new Date().toLocaleString('id-ID');

    try {
      const stickers = await Promise.all(tags.map(async tag => {
        const r = tag.vehicle;

        const qr = await QRCode.toDataURL(
          `No Pol: ${r.nopol || '-'}\nTransporter: ${r.trnp || '-'}\nRFID: ${tag.rfid || '-'}`,
          { width: 220, margin: 4 }
        );

        return `<div class="sticker">
          <img src="${qr}">
          <div class="circle">1 - 5</div>
          <div class="info">
            <b>${r.nopol || '-'}</b>
            <strong>${r.trnp || '-'}</strong>
            <span>Tgl Cetak: ${printed}</span>
          </div>
        </div>`;
      }));

      win.document.write(`<html><head><title>RFID Tag</title>
        <style>
          @page{size:A4;margin:0}
          body{margin:30px;font-family:Arial}
          .sticker{
            width:720px;
            min-height:155px;
            margin:auto auto 28px;
            display:flex;
            align-items:center;
            gap:18px;
            page-break-inside:avoid
          }
          .sticker img{width:125px;height:125px}
          .circle{
            width:32px;
            height:32px;
            border:2px solid #222;
            border-radius:50%;
            display:flex;
            align-items:center;
            justify-content:center;
            font-size:10px;
            font-weight:bold;
            transform:translateY(-40px)
          }
          .info{text-align:center;min-width:350px}
          .info b{display:block;font-size:40px}
          .info strong{display:block;font-size:22px;margin:8px}
          .info span{font-size:18px;font-weight:bold}
        </style>
      </head>
      <body>${stickers.join('')}</body></html>`);

      win.document.close();

      win.onload = () => {
        win.focus();
        win.print();
      };

      win.onafterprint = async () => {
        try {
          const res = await fetch(`${API}/api/rfid/mark-printed`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ids: tags.map(tag => tag.id)
            })
          });

          const json = await res.json();

          if (!res.ok) {
            throw new Error(json.message || 'Gagal menyimpan status cetak');
          }

          setSelected(new Set());
          await fetchData();

        } catch (error) {
          alert(error.message);
        } finally {
          win.close();
        }
      };

    } catch (error) {
      win.close();
      alert(`Gagal menyiapkan cetakan: ${error.message}`);
    }
  };

  const columns = [
    'No',
    'Document Number',
    'Sequence',
    'Location',
    'Transporter',
    'Nopol',
    'Category',
    'Required / Paired / Printed Tags',
    'Status',
    'RFID',
    'Last Sync',
    'Action',
    'Select'
  ];

  return <div>
    <div style={{
      fontSize: 14,
      color: '#455A64',
      marginBottom: 10
    }}>
      Monitoring permintaan RFID Tag
    </div>

    <Card style={{
      border: '1px solid #e1e5eb',
      borderRadius: 10,
      overflow: 'hidden'
    }}>
      <div style={{
        display: 'flex',
        gap: 8,
        padding: '12px 20px',
        flexWrap: 'wrap',
        alignItems: 'center'
      }}>
        <input
          placeholder="Search..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ ...input, width: 220 }}
        />

        <select
          value={status}
          onChange={e => setStatus(e.target.value)}
          style={input}
        >
          <option value="ALL">All Status</option>
          {ACTIVE.map(x => (
            <option key={x} value={x}>{LABEL[x]}</option>
          ))}
          <option value="COMPLETE">Complete</option>
        </select>

        <input
          type="date"
          value={date}
          onChange={e => setDate(e.target.value)}
          style={input}
        />

        <select
          value={location}
          onChange={e => setLocation(e.target.value)}
          style={input}
        >
          <option value="ALL">All Location</option>
          {[...new Set(requests.map(x => x.location))]
            .filter(Boolean)
            .map(x => <option key={x}>{x}</option>)}
        </select>

        <button
          onClick={() => fetchData(true)}
          disabled={loading}
          style={{ ...button, width: 34, height: 34, padding: 0 }}
          title="Reload"
        >
          <i className="ti ti-refresh" />
        </button>

        <span style={{ fontSize: 10, color: '#607d8b' }}>
          Last Reload: {lastReload || '-'}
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
          width: '100%',
          tableLayout: 'fixed',
          borderCollapse: 'collapse'
        }}>
          <colgroup>
            {[3, 10, 5, 7, 8, 7, 6, 12, 8, 14, 7, 7, 6].map((w, i) =>
              <col key={i} style={{ width: `${w}%` }} />
            )}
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
                      checked={
                        filtered.length > 0 &&
                        filtered.every(x => selected.has(x.id))
                      }
                      onChange={toggleAll}
                    />
                  ) : title}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {loading ? (
              <tr>
                <td colSpan="13" style={empty}>Loading...</td>
              </tr>
            ) : !filtered.length ? (
              <tr>
                <td colSpan="13" style={empty}>Data tidak ditemukan</td>
              </tr>
            ) : filtered.map((x, i) => (
              <tr key={x.id} style={{ borderBottom: '1px solid #eee' }}>
                <td style={cell}>{i + 1}</td>
                <td style={{ ...cell, textAlign: 'left' }}>
                  {x.doc_no || '-'}
                </td>
                <td style={cell}>{x.seq || '-'}</td>
                <td style={cell}>{x.location || '-'}</td>
                <td style={cell}>{x.transporter || '-'}</td>
                <td style={cell}>{x.nopol || '-'}</td>
                <td style={cell}>{x.category || '-'}</td>
                <td style={cell}>
                  {x.required} / {x.paired} / {x.printed}
                </td>

                <td style={cell}>
                  <span style={{
                    padding: '4px 7px',
                    borderRadius: 12,
                    background: COLOR[x.status][0],
                    color: COLOR[x.status][1],
                    whiteSpace: 'nowrap'
                  }}>
                    {LABEL[x.status]}
                  </span>
                </td>

                <td style={cell}>
                  {x.paired_rfids.length === 0 ? '-' :
                    x.paired_rfids.map((item, index) => (
                      <div
                        key={`${item.rfid}-${index}`}
                        style={{
                          display: 'flex',
                          justifyContent: 'center',
                          alignItems: 'center',
                          gap: 3,
                          marginBottom: 4
                        }}
                      >
                        <span style={{
                          textDecoration: item.copied ? 'line-through' : 'none',
                          overflowWrap: 'anywhere'
                        }}>
                          {item.rfid}
                        </span>

                        <button
                          onClick={() => copyRFID(x.rows[0].id, item.rfid)}
                          style={{
                            ...button,
                            padding: '2px 4px',
                            fontSize: 8
                          }}
                          title={item.copied ? 'Sudah dicopy' : 'Copy RFID'}
                        >
                          <i className="ti ti-copy" />
                        </button>
                      </div>
                    ))
                  }
                </td>

                <td style={cell}>{formatTime(x.last_sync)}</td>

                <td style={cell}>
                  <button
                    onClick={() => setDetail(x)}
                    style={button}
                    title="Detail"
                  >
                    <i className="ti ti-eye" />
                  </button>

                  {x.paired > x.printed && (
                    <button
                      onClick={() => print([x])}
                      style={button}
                      title="Print"
                    >
                      <i className="ti ti-printer" />
                    </button>
                  )}

                  {x.status === 'PRINTED' && (
                    <button
                      onClick={() => setChecking(x)}
                      style={{
                        ...button,
                        background: '#fff7d6',
                        color: '#9a7600'
                      }}
                    >
                      Check
                    </button>
                  )}

                  {x.status !== 'COMPLETE' && x.paired < x.required && (
                    <button
                      onClick={() => openPairing(x)}
                      style={blue}
                    >
                      Pair
                    </button>
                  )}
                </td>

                <td style={cell}>
                  <input
                    type="checkbox"
                    checked={selected.has(x.id)}
                    onChange={() => toggle(x.id)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>

    {pairing && (
      <Modal>
        <h4>Pair RFID Tag</h4>

        <p style={{ fontSize: 12 }}>
          Document: <b>{pairing.doc_no}</b>
        </p>

        <div style={{
          background: '#f5f7fa',
          padding: 15,
          borderRadius: 8,
          textAlign: 'center'
        }}>
          <small>Nomor Urut RFID Berikutnya</small>

          <div style={{
            fontSize: 28,
            fontWeight: 'bold',
            color: '#234F9A'
          }}>
            {pairing.next_number_order ?? '-'}
          </div>

          <div style={{
            borderTop: '1px solid #dfe3e8',
            marginTop: 12,
            paddingTop: 12
          }}>
            <small>Nomor RFID</small>

            <div style={{
              fontSize: 16,
              fontWeight: 'bold',
              color: '#263238',
              overflowWrap: 'anywhere',
              marginTop: 5
            }}>
              {pairing.display_rfid}
            </div>
          </div>
        </div>

        <p style={{
          fontSize: 11,
          color: '#78909C',
          textAlign: 'center'
        }}>
          RFID diambil otomatis dari hasil scan yang belum dipasangkan.
        </p>

        <div style={modalButtons}>
          <button
            onClick={() => setPairing(null)}
            style={cancel}
          >
            Cancel
          </button>

          <button onClick={pair} style={blue}>
            Pair
          </button>
        </div>
      </Modal>
    )}

    {checking && (
      <Modal>
        <h4>Final RFID Check</h4>

        <p style={{ fontSize: 12 }}>
          Document: <b>{checking.doc_no}</b>
        </p>

        <p style={{ fontSize: 11 }}>
          Pastikan RFID yang sudah diprint sesuai sebelum menyelesaikan proses.
        </p>

        <div style={modalButtons}>
          <button
            onClick={() => setChecking(null)}
            style={cancel}
          >
            Cancel
          </button>

          <button
            onClick={verify}
            style={{ ...blue, background: '#2e7d32' }}
          >
            Verify
          </button>
        </div>
      </Modal>
    )}

    {detail && (
      <Modal>
        <h4>Detail Request</h4>

        <div style={{
          maxHeight: '60vh',
          overflow: 'auto'
        }}>
          {detail.rows.map((row, i) => (
            <div key={i}>
              {Object.entries(row)
                .filter(([key]) => key !== 'item_type')
                .map(([key, value]) => (
                  <div key={key} style={detailRow}>
                    <b style={{ color: '#263238' }}>{key}</b>

                    <span style={{ color: '#263238' }}>
                      {['rfid', 'printed_at'].includes(key) &&
                      ![
                        'PAIRED',
                        'PARTIALLY_PRINTED',
                        'PRINTED',
                        'VERIFIED',
                        'COMPLETE'
                      ].includes(row.process_status)
                        ? '-'
                        : value ?? '-'}
                    </span>
                  </div>
                ))}
            </div>
          ))}
        </div>

        <div style={modalButtons}>
          <button
            onClick={() => setDetail(null)}
            style={cancel}
          >
            Close
          </button>
        </div>
      </Modal>
    )}
  </div>;
}