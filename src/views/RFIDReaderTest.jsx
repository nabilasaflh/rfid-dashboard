import { useRef, useState } from 'react';

export default function RFIDReaderTest() {
  const [supported] = useState('serial' in navigator);
  const [connected, setConnected] = useState(false);
  const [logs, setLogs] = useState([]);
  const [epc, setEpc] = useState('');

  const portRef = useRef(null);
  const readerRef = useRef(null);
  const keepReadingRef = useRef(false);

  const addLog = (message) => {
    setLogs((prev) => [
      ...prev,
      `${new Date().toLocaleTimeString()} - ${message}`
    ]);
  };

  const toHex = (data) =>
    Array.from(data)
      .map((byte) => byte.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');

  const parseEPC = (value) => {
    const bytes = Array.from(value);

    if (bytes.length < 6) return null;

    const tagCount = bytes[4];

    if (!tagCount) return null;

    let pos = 5;

    for (let i = 0; i < tagCount; i++) {
      if (pos >= bytes.length) break;

      const epcLength = bytes[pos];

      if (
        !epcLength ||
        pos + 1 + epcLength > bytes.length
      ) {
        break;
      }

      const result = bytes
        .slice(pos + 1, pos + 1 + epcLength)
        .map((byte) =>
          byte.toString(16).padStart(2, '0').toUpperCase()
        )
        .join('');

      if (result) return result;

      pos += epcLength + 1;
    }

    return null;
  };

  const connectReader = async () => {
    try {
      if (!('serial' in navigator)) {
        addLog('Web Serial tidak didukung browser.');
        return;
      }

      const port = await navigator.serial.requestPort();

      await port.open({
        baudRate: 57600,
        dataBits: 8,
        stopBits: 1,
        parity: 'none',
        flowControl: 'none'
      });

      portRef.current = port;
      setConnected(true);

      addLog('RFID Reader berhasil terhubung.');
      addLog('Port berhasil dibuka.');
      addLog('Baud rate: 57600');

      startReading(port);
    } catch (error) {
      console.error(error);
      addLog(`ERROR: ${error.message}`);
      setConnected(false);
    }
  };

  const startReading = async (port) => {
    if (!port.readable) {
      addLog('Port tidak memiliki readable stream.');
      return;
    }

    keepReadingRef.current = true;

    const reader = port.readable.getReader();
    readerRef.current = reader;

    try {
      while (keepReadingRef.current) {
        const { value, done } = await reader.read();

        if (done) break;

        if (value && value.length > 0) {
          addLog(`RX: ${toHex(value)}`);

          const detectedEpc = parseEPC(value);

          if (detectedEpc) {
            setEpc(detectedEpc);
            addLog(`EPC TERDETEKSI: ${detectedEpc}`);
          }
        }
      }
    } catch (error) {
      if (keepReadingRef.current) {
        addLog(`READ ERROR: ${error.message}`);
      }
    } finally {
      reader.releaseLock();
      readerRef.current = null;
    }
  };

  const sendInventory = async () => {
    const port = portRef.current;

    if (!port || !port.writable) {
      addLog('Reader belum terhubung.');
      return;
    }

    try {
      const command = new Uint8Array([
        0x06,
        0xFF,
        0x01,
        0x04,
        0x00,
        0x7E,
        0xF3
      ]);

      const writer = port.writable.getWriter();

      await writer.write(command);
      writer.releaseLock();

      addLog(`TX: ${toHex(command)}`);
      addLog('Inventory command dikirim.');
      addLog('Menunggu response reader...');
    } catch (error) {
      console.error(error);
      addLog(`WRITE ERROR: ${error.message}`);
    }
  };

  const disconnectReader = async () => {
    try {
      keepReadingRef.current = false;

      if (readerRef.current) {
        await readerRef.current.cancel();
        readerRef.current = null;
      }

      if (portRef.current) {
        await portRef.current.close();
        portRef.current = null;
      }

      setConnected(false);

      addLog('RFID Reader disconnected.');
    } catch (error) {
      console.error(error);
      addLog(`DISCONNECT ERROR: ${error.message}`);
    }
  };

  return (
    <div style={{ padding: 30 }}>
      <h2>RFID Reader Test</h2>

      <p>
        Web Serial:{' '}
        <strong>
          {supported ? 'Supported' : 'Not Supported'}
        </strong>
      </p>

      <p>
        Status:{' '}
        <strong>
          {connected ? 'Connected' : 'Disconnected'}
        </strong>
      </p>

      <p>
        EPC:{' '}
        <strong>
          {epc || '-'}
        </strong>
      </p>

      <div style={{ marginBottom: 20 }}>
        <button
          onClick={connectReader}
          disabled={!supported || connected}
          style={{ marginRight: 10 }}
        >
          Connect RFID Reader
        </button>

        <button
          onClick={sendInventory}
          disabled={!connected}
          style={{ marginRight: 10 }}
        >
          Test Inventory
        </button>

        <button
          onClick={disconnectReader}
          disabled={!connected}
        >
          Disconnect
        </button>
      </div>

      <div
        style={{
          padding: 15,
          background: '#111',
          color: '#0f0',
          minHeight: 300,
          fontFamily: 'monospace',
          whiteSpace: 'pre-wrap'
        }}
      >
        {logs.length > 0
          ? logs.join('\n')
          : 'Belum ada aktivitas...'}
      </div>
    </div>
  );
}