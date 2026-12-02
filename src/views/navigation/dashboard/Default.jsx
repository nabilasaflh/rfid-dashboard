
import { useEffect, useMemo, useState } from 'react';
import Card from 'react-bootstrap/Card';

const API = 'http://localhost:5000';

const C = {
  primary: '#234F9A',
  text: '#263238',
  muted: '#607d8b',
  border: '#e1e5eb',
  header: '#eaf0f7',
  green: '#16a34a',
  orange: '#ea8c16',
  red: '#dc4545',
  blue: '#3975c6'
};

const statusColors = {
  PRINTED: { color: C.orange, bg: '#fff5e5' },
  PROCESSED: { color: C.blue, bg: '#eaf2ff' },
  COMPLETE: { color: C.green, bg: '#e9f7ef' },
  UNPAIRED: { color: C.red, bg: '#fff0f0' }
};

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const parseDate = value => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

const formatDate = value => {
  const d = parseDate(value);
  return d ? d.toLocaleString('id-ID', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  }) : '-';
};

const getRecordDate = row =>
  row.last_synced_at || row.tgl || row.printed_at;

const getStatus = row => {
  const sticker = String(row.sticker_status || '').toUpperCase();
  const process = String(row.process_status || '').toUpperCase();

  if (sticker === 'COMPLETE' || process === 'COMPLETE') return 'COMPLETE';
  if (sticker === 'PROCESSED' || process === 'PROCESSED' || sticker === 'SCANNED' || row.scanned_rfid) return 'PROCESSED';
  if (sticker === 'PRINTED' || row.printed_at) return 'PRINTED';
  return 'UNPAIRED';
};

const cardStyle = {
  border: `1px solid ${C.border}`,
  borderRadius: 10,
  boxShadow: 'none',
  height: '100%'
};

const title = { color: C.text, fontSize: 13, fontWeight: 600, marginBottom: 3 };
const subtitle = { color: C.muted, fontSize: 10 };

const inputStyle = {
  height: 34, padding: '0 9px', border: `1px solid ${C.border}`,
  borderRadius: 7, color: C.text, background: '#fff', fontSize: 10
};

const th = {
  position: 'sticky', top: 0, zIndex: 2,
  padding: '9px 8px', background: C.header,
  color: C.text, fontSize: 10, fontWeight: 600,
  textAlign: 'left', whiteSpace: 'nowrap'
};

const td = {
  padding: '9px 8px', color: C.text, fontSize: 10,
  borderBottom: '1px solid #edf0f3',
  verticalAlign: 'middle', overflow: 'hidden',
  textOverflow: 'ellipsis'
};

function Badge({ status }) {
  const s = statusColors[status] || statusColors.UNPAIRED;
  return (
    <span style={{
      color: s.color, background: s.bg, padding: '4px 9px',
      borderRadius: 20, fontSize: 9, fontWeight: 600, whiteSpace: 'nowrap'
    }}>
      {status}
    </span>
  );
}

function Empty({ children }) {
  return (
    <div style={{ padding: '25px 12px', textAlign: 'center', color: C.muted, fontSize: 10 }}>
      {children}
    </div>
  );
}

export default function DefaultPage() {
  const [rfidData, setRfidData] = useState([]);
  const [stickerData, setStickerData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastReload, setLastReload] = useState(null);

  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState(today());
  const [appliedStart, setAppliedStart] = useState(today());
  const [appliedEnd, setAppliedEnd] = useState(today());

  const fetchDashboard = async () => {
    try {
      setLoading(true);
      setError('');

      const [a, b] = await Promise.all([
        fetch(`${API}/api/rfid-with-status`),
        fetch(`${API}/api/sticker-request`)
      ]);

      if (!a.ok || !b.ok) throw new Error('Gagal mengambil data dari server.');

      const [rfid, sticker] = await Promise.all([a.json(), b.json()]);
      setRfidData(Array.isArray(rfid) ? rfid : []);
      setStickerData(Array.isArray(sticker) ? sticker : []);
      setLastReload(new Date());
    } catch (err) {
      console.error(err);
      setError('Data gagal dimuat. Pastikan backend berjalan di localhost:5000.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const allData = useMemo(() => {
    const map = new Map();

    rfidData.forEach(row => {
      map.set(row.id ?? `${row.doc_no}-${row.rfid}`, { ...row });
    });

    stickerData.forEach(row => {
      const key = row.id ?? `${row.doc_no}-${row.rfid}`;
      map.set(key, { ...map.get(key), ...row });
    });

    return [...map.values()];
  }, [rfidData, stickerData]);

  // Filter tanggal berdasarkan tanggal data permintaan.
  const filteredData = useMemo(() => {
    const start = appliedStart ? new Date(`${appliedStart}T00:00:00`) : null;
    const end = appliedEnd ? new Date(`${appliedEnd}T23:59:59.999`) : null;

    return allData.filter(row => {
      const date = parseDate(getRecordDate(row));
      if (!date) return false;
      return (!start || date >= start) && (!end || date <= end);
    });
  }, [allData, appliedStart, appliedEnd]);

  const counts = useMemo(() => {
    const result = {
      total: filteredData.length,
      PRINTED: 0,
      PROCESSED: 0,
      COMPLETE: 0,
      UNPAIRED: 0
    };

    filteredData.forEach(row => result[getStatus(row)]++);
    return result;
  }, [filteredData]);

  // Grafik mengikuti seluruh rentang filter, tidak dibatasi 31 hari.
  const chartData = useMemo(() => {
    const dates = filteredData
      .map(row => parseDate(getRecordDate(row)))
      .filter(Boolean);

    let start = appliedStart
      ? new Date(`${appliedStart}T00:00:00`)
      : dates.length ? new Date(Math.min(...dates.map(d => d.getTime()))) : new Date();

    let end = appliedEnd
      ? new Date(`${appliedEnd}T00:00:00`)
      : dates.length ? new Date(Math.max(...dates.map(d => d.getTime()))) : new Date();

    start.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);

    if (end < start) return [];

    const days = Math.floor((end - start) / 86400000) + 1;

    return Array.from({ length: days }, (_, i) => {
      const date = new Date(start);
      date.setDate(date.getDate() + i);

      const total = filteredData.filter(row => {
        const d = parseDate(getRecordDate(row));
        return d && d.toDateString() === date.toDateString();
      }).length;

      return {
        label: date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
        total
      };
    });
  }, [filteredData, appliedStart, appliedEnd]);

  const activities = useMemo(() => {
    const result = [];

    filteredData.forEach(row => {
      const doc = row.doc_no || '-';
      const status = getStatus(row);

      if (row.copied_at) {
        result.push({
          title: 'RFID selesai diproses',
          desc: `${doc} berhasil diselesaikan`,
          date: row.copied_at,
          status: 'COMPLETE'
        });
      } else if (row.printed_at) {
        result.push({
          title: 'Sticker berhasil dicetak',
          desc: `${doc} telah dicetak`,
          date: row.printed_at,
          status: 'PRINTED'
        });
      } else if (row.scanned_rfid) {
        result.push({
          title: 'RFID berhasil dipindai',
          desc: `${doc} telah dipindai`,
          date: row.scanned_at || row.last_synced_at,
          status: 'PROCESSED'
        });
      } else if (status === 'COMPLETE' || status === 'PROCESSED') {
        result.push({
          title: status === 'COMPLETE' ? 'RFID selesai diproses' : 'RFID telah diproses',
          desc: `${doc} telah diperbarui`,
          date: row.last_synced_at || row.tgl,
          status
        });
      }
    });

    return result
      .filter(x => x.date)
      .sort((a, b) => (parseDate(b.date)?.getTime() || 0) - (parseDate(a.date)?.getTime() || 0))
      .slice(0, 5);
  }, [filteredData]);

  const recentRequests = useMemo(() => {
    return [...filteredData].sort((a, b) => {
      const da = parseDate(getRecordDate(a))?.getTime() || 0;
const db = parseDate(getRecordDate(b))?.getTime() || 0;
      return db - da || Number(b.id || 0) - Number(a.id || 0);
    });
  }, [filteredData]);

  const statCards = [
    ['Printed', counts.PRINTED, 'Sticker telah dicetak', 'ti-printer', C.orange, '#fff5e5'],
    ['Processed', counts.PROCESSED, 'RFID telah diproses', 'ti-refresh', C.blue, '#eaf2ff'],
    ['Complete', counts.COMPLETE, 'Proses telah selesai', 'ti-circle-check', C.green, '#e9f7ef'],
    ['Unpaired', counts.UNPAIRED, 'Belum dipasangkan', 'ti-alert-circle', C.red, '#fff0f0']
  ];

  const maxChart = Math.max(1, ...chartData.map(x => x.total));
  const pieColors = [C.orange, C.blue, C.green, C.red];
  const pieValues = [counts.PRINTED, counts.PROCESSED, counts.COMPLETE, counts.UNPAIRED];
  const pieTotal = pieValues.reduce((a, b) => a + b, 0);
  let pieOffset = 0;
  const pieGradient = pieTotal
    ? pieValues.map((value, i) => {
        const from = pieOffset / pieTotal * 100;
        pieOffset += value;
        const to = pieOffset / pieTotal * 100;
        return `${pieColors[i]} ${from}% ${to}%`;
      }).join(', ')
    : '#e9edf2 0% 100%';

  return (
    <div style={{ color: C.text }}>
      {error && (
        <div style={{
          padding: 11, borderRadius: 7, background: '#fff0f0',
          color: C.red, fontSize: 11, marginBottom: 15
        }}>
          <i className="ti ti-alert-circle" style={{ marginRight: 7 }} />
          {error}
        </div>
      )}


{/* Refresh Data */}
<div style={{
  display: 'flex',
  justifyContent: 'flex-end',
  alignItems: 'center',
  gap: 12,
  marginBottom: 15
}}>
  <span style={{ fontSize: 9, color: C.muted }}>
    Last Reload: {formatDate(lastReload)}
  </span>

  <button
    onClick={fetchDashboard}
    disabled={loading}
    style={{
      border: 'none',
      background: '#f1f5f9',
      color: C.primary,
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


      {/* Four Status Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
        gap: 14, marginBottom: 18
      }}>
        {statCards.map(([name, value, desc, icon, color, bg]) => (
          <Card key={name} style={cardStyle}>
            <Card.Body style={{
              padding: '17px 18px',
              display: 'flex',
              justifyContent: 'space-between'
            }}>
              <div>
                <div style={{ fontSize: 11, color: C.muted, marginBottom: 9 }}>{name}</div>
                <div style={{ fontSize: 25, fontWeight: 600, color: C.primary }}>
                  {loading ? '—' : value.toLocaleString('id-ID')}
                </div>
                <div style={{ fontSize: 9, color: C.muted, marginTop: 7 }}>{desc}</div>
              </div>
              <div style={{
                width: 38, height: 38, borderRadius: 9,
                display: 'grid', placeItems: 'center',
                color, background: bg, fontSize: 19
              }}>
                <i className={`ti ${icon}`} />
              </div>
            </Card.Body>
          </Card>
        ))}
      </div>

      {/* Total Data and Date Filter */}
      <Card style={{ ...cardStyle, marginBottom: 18 }}>
        <Card.Body style={{ padding: '14px 18px' }}>
          <div style={{
            display: 'flex', justifyContent: 'space-between',
            alignItems: 'center', flexWrap: 'wrap', gap: 15
          }}>
            <div>
              <div style={{ fontSize: 11, color: C.muted }}>Total Data</div>
              <div style={{ fontSize: 22, fontWeight: 600, color: C.primary, marginTop: 3 }}>
                {loading ? '—' : counts.total.toLocaleString('id-ID')}
                <span style={{ fontSize: 10, fontWeight: 400, color: C.muted, marginLeft: 7 }}>
                  Data sesuai periode
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 10, color: C.muted }}>Filter tanggal:</span>
              <input type="date" value={startDate} max={endDate || undefined}
                onChange={e => setStartDate(e.target.value)} style={inputStyle} />
              <span style={{ fontSize: 10, color: C.muted }}>sampai</span>
              <input type="date" value={endDate} min={startDate || undefined}
                onChange={e => setEndDate(e.target.value)} style={inputStyle} />
              <button
                onClick={() => {
                  setAppliedStart(startDate);
                  setAppliedEnd(endDate);
                }}
                style={{
                  height: 34, padding: '0 12px', border: 'none',
                  borderRadius: 6, background: C.primary, color: '#fff',
                  fontSize: 10, cursor: 'pointer'
                }}
              >
                <i className="ti ti-filter" style={{ marginRight: 5 }} />
                Terapkan
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 9 }}>
            <button
              onClick={() => {
                setStartDate('');
                setEndDate('');
                setAppliedStart('');
                setAppliedEnd('');
              }}
              style={{
                border: 'none', background: 'transparent',
                color: C.primary, fontSize: 9, cursor: 'pointer'
              }}
            >
              Tampilkan Semua
            </button>
          </div>
        </Card.Body>
      </Card>

      {/* Activity Chart and Recent Activity */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1.7fr) minmax(260px, 1fr)',
        gap: 18, marginBottom: 18
      }}>
        <Card style={cardStyle}>
          <Card.Body style={{ padding: 18 }}>
            <div style={title}>Aktivitas RFID</div>
            <div style={{ ...subtitle, marginBottom: 20 }}>Jumlah data berdasarkan tanggal</div>

            <div style={{
              height: 235, overflowX: 'auto', overflowY: 'hidden',
              borderBottom: `1px solid ${C.border}`,
              padding: '0 2px 5px'
            }}>
              <div style={{
                height: 190, minWidth: `${Math.max(100, chartData.length * 34)}px`,
                display: 'flex', alignItems: 'flex-end', gap: 7
              }}>
                {chartData.map((item, i) => (
                  <div key={i} title={`${item.label}: ${item.total} data`}
                    style={{
                      flex: '1 0 22px', height: '100%',
                      display: 'flex', flexDirection: 'column',
                      justifyContent: 'flex-end', alignItems: 'center', gap: 5
                    }}>
                    <span style={{ fontSize: 9, color: C.muted }}>
                      {item.total || ''}
                    </span>
                    <div style={{
                      width: '75%', maxWidth: 34,
                      height: item.total ? Math.max(5, item.total / maxChart * 145) : 2,
                      borderRadius: '5px 5px 0 0',
                      background: C.primary,
                      opacity: item.total ? 1 : 0.15
                    }} />
                    <span style={{
                      fontSize: 8, color: C.muted,
                      whiteSpace: 'nowrap', marginTop: 4
                    }}>
                      {item.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{
              marginTop: 18, paddingTop: 10,
              borderTop: `1px solid ${C.border}`,
              display: 'flex', justifyContent: 'space-between',
              fontSize: 9, color: C.muted
            }}>
              <span>Total data pada periode terpilih</span>
              <strong style={{ color: C.text }}>{filteredData.length} data</strong>
            </div>
          </Card.Body>
        </Card>

        <Card style={cardStyle}>
          <Card.Body style={{ padding: 18 }}>
            <div style={title}>Aktivitas Terbaru</div>
            <div style={{ ...subtitle, marginBottom: 16 }}>Aktivitas pada periode terpilih</div>

            {loading ? <Empty>Memuat aktivitas...</Empty> :
              activities.length === 0 ? <Empty>Belum ada aktivitas.</Empty> :
              activities.map((item, i) => (
                <div key={i} style={{
                  display: 'flex', gap: 10, paddingBottom: 13,
                  marginBottom: 12,
                  borderBottom: i !== activities.length - 1 ? '1px solid #edf0f3' : 'none'
                }}>
                  <div style={{
                    width: 36, height: 36, flexShrink: 0, borderRadius: 9,
                    background: statusColors[item.status].bg,
                    color: statusColors[item.status].color,
                    display: 'grid', placeItems: 'center'
                  }}>
                    <i className={`ti ${
                      item.status === 'COMPLETE' ? 'ti-check' :
                      item.status === 'PRINTED' ? 'ti-printer' : 'ti-scan'
                    }`} />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 10, fontWeight: 600 }}>{item.title}</div>
                    <div style={{ fontSize: 9, color: C.muted, marginTop: 3 }}>{item.desc}</div>
                    <div style={{ fontSize: 8, color: '#90a0aa', marginTop: 5 }}>
                      {formatDate(item.date)}
                    </div>
                  </div>
                </div>
              ))
            }
          </Card.Body>
        </Card>
      </div>

      {/* New Status Pie Chart */}
      <Card style={{ ...cardStyle, marginBottom: 18 }}>
        <Card.Body style={{ padding: 18 }}>
          <div style={title}>Distribusi Status RFID</div>
          <div style={{ ...subtitle, marginBottom: 18 }}>
            Perbandingan status berdasarkan periode yang dipilih
          </div>

          <div style={{
            display: 'flex', alignItems: 'center',
            justifyContent: 'center', flexWrap: 'wrap', gap: 35
          }}>
            <div style={{
              width: 180, height: 180, borderRadius: '50%',
              background: `conic-gradient(${pieGradient})`,
              display: 'grid', placeItems: 'center', flexShrink: 0
            }}>
              <div style={{
                width: 112, height: 112, borderRadius: '50%',
                background: '#fff', display: 'flex',
                flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center'
              }}>
                <strong style={{ fontSize: 23, color: C.primary }}>
                  {loading ? '—' : pieTotal.toLocaleString('id-ID')}
                </strong>
                <span style={{ fontSize: 9, color: C.muted }}>Total Data</span>
              </div>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(130px, 1fr))',
              gap: '18px 28px',
              flex: '1 1 300px',
              maxWidth: 470
            }}>
              {statCards.map(([name, value, , , color]) => (
                <div key={name}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 5 }}>
                    <span style={{
                      width: 10, height: 10, borderRadius: 3,
                      background: color, flexShrink: 0
                    }} />
                    <span style={{ fontSize: 10, color: C.muted }}>{name}</span>
                  </div>
                  <div style={{ fontSize: 20, fontWeight: 600, color: C.text }}>
                    {loading ? '—' : value.toLocaleString('id-ID')}
                  </div>
                  <div style={{ fontSize: 9, color: C.muted }}>
                    {pieTotal ? `${(value / pieTotal * 100).toFixed(1)}%` : '0%'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Card.Body>
      </Card>

      {/* All Filtered Requests */}
      <Card style={cardStyle}>
        <Card.Body style={{ padding: 0 }}>
          <div style={{
            padding: '16px 18px', display: 'flex',
            justifyContent: 'space-between', alignItems: 'center',
            flexWrap: 'wrap', gap: 10
          }}>
            <div>
              <div style={title}>Permintaan Terbaru</div>
              <div style={subtitle}>Seluruh permintaan sesuai tanggal yang dipilih</div>
            </div>
            <span style={{ fontSize: 10, color: C.muted }}>
              {recentRequests.length.toLocaleString('id-ID')} data
            </span>
          </div>

          <div style={{
            maxHeight: 420, overflowY: 'auto',
            overflowX: 'auto', borderTop: `1px solid ${C.border}`
          }}>
            <table style={{
              width: '100%', minWidth: 650,
              tableLayout: 'fixed', borderCollapse: 'collapse'
            }}>
              <colgroup>
                <col style={{ width: '5%' }} />
                <col style={{ width: '19%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '10%' }} />
              </colgroup>
              <thead>
                <tr>
                  {['No', 'Document Number', 'Category', 'No. Polisi', 'Transporter', 'Status', 'Tanggal'].map(x => (
                    <th key={x} style={th}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan="7"><Empty>Memuat data...</Empty></td></tr>
                ) : recentRequests.length === 0 ? (
                  <tr><td colSpan="7"><Empty>Tidak ada permintaan pada tanggal yang dipilih.</Empty></td></tr>
                ) : recentRequests.map((row, i) => (
                  <tr key={row.id ?? i}>
                    <td style={td}>{i + 1}</td>
                    <td style={{ ...td, wordBreak: 'break-word' }}>{row.doc_no || '-'}</td>
                    <td style={td}>{row.ktgr || '-'}</td>
                    <td style={td}>{row.nopol || '-'}</td>
                    <td style={td}>{row.trnp || '-'}</td>
                    <td style={td}><Badge status={getStatus(row)} /></td>
                    <td style={td}>{formatDate(getRecordDate(row))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{
            padding: '10px 18px', borderTop: `1px solid ${C.border}`,
            display: 'flex', justifyContent: 'space-between',
            flexWrap: 'wrap', gap: 7, fontSize: 9, color: C.muted
          }}>
            <span>Menampilkan {recentRequests.length} permintaan</span>
            <span>Last Reload: {formatDate(lastReload)}</span>
          </div>
        </Card.Body>
      </Card>
    </div>
  );
}
