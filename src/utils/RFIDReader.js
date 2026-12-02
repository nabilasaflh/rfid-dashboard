
let port = null;
let scanning = false;
let writing = false;
let readingInfo = false;

let scanStop = null;
let scanDone = Promise.resolve();

const CONFIG = {
  baudRate: 57600,
  dataBits: 8,
  stopBits: 1,
  parity: "none",
  flowControl: "none",
};

const INVENTORY = new Uint8Array([
  0x06, 0xff, 0x01, 0x04, 0x00, 0x7e, 0xf3,
]);

const LEGACY_HEADER = [
  0x15, 0x00, 0x01, 0x01, 0x01, 0x01, 0x0c,
];

const toHex = data =>
  Array.from(data || [], b =>
    b.toString(16).padStart(2, "0").toUpperCase()
  ).join("");

function crc16(data) {
  let crc = 0xffff;

  for (const byte of data) {
    crc ^= byte;

    for (let i = 0; i < 8; i++) {
      crc = crc & 1
        ? (crc >>> 1) ^ 0x8408
        : crc >>> 1;
    }
  }

  return crc & 0xffff;
}

// EPC harus berupa HEX dengan panjang genap.
function encodeEPC(value) {
  const epc = String(value ?? "")
    .replace(/\s/g, "")
    .toUpperCase();

  if (!/^(?:[0-9A-F]{4}){1,31}$/.test(epc)) {
    throw new Error(
      "EPC harus HEX dengan panjang kelipatan 4, maksimal 124 karakter."
    );
  }

  return Uint8Array.from(
    epc.match(/.{2}/g),
    byte => parseInt(byte, 16)
  );
}

// MEMBUAT FRAME WRITE


function buildWriteEPCFrame(newValue) {
  const newBytes = encodeEPC(newValue);
  const words = newBytes.length / 2;

  if (!words || words > 15) {
    throw new Error("Panjang EPC harus 1–15 word.");
  }

  const body = [
    words,                  // ENum: panjang EPC dalam word
    0x00, 0x00, 0x00, 0x00, // Access Password
    ...newBytes,            // EPC baru
  ];

  const packet = [
    body.length + 4,
    0x00,                   // Reader address
    0x04,                   // Write EPC
    ...body,
  ];

  const crc = crc16(packet);
  packet.push(crc & 0xff, (crc >> 8) & 0xff);

  return new Uint8Array(packet);
}



// KONEKSI READER
export async function connectRFIDReader() {
  if (!("serial" in navigator)) {
    throw new Error("Gunakan Google Chrome atau Microsoft Edge.");
  }

  if (!port) {
    const ports = await navigator.serial.getPorts();
    port = ports[0] || await navigator.serial.requestPort();
  }

  if (port.readable && port.writable) {
    return port;
  }

  if (!port.readable && !port.writable) {
    await port.open(CONFIG);
    console.log("[RFID] Reader berhasil terhubung.");
    return port;
  }

  throw new Error(
    "Port tidak normal. Disconnect lalu hubungkan kembali."
  );
}

// PARSE HASIL INVENTORY
function parseInventory(buffer) {
  for (let i = 0; i <= buffer.length - 8; i++) {
    if (
      buffer[i + 1] !== 0x00 ||
      buffer[i + 2] !== 0x01 ||
      buffer[i + 3] !== 0x01 ||
      buffer[i + 4] !== 0x01 ||
      buffer[i + 5] !== 0x01
    ) continue;

    const length = buffer[i] + 1;

    if (length < 8 || buffer.length - i < length) {
      continue;
    }

    const frame = buffer.slice(i, i + length);
    const count = frame[6];

    if (7 + count <= frame.length) {
      const epc = toHex(frame.slice(7, 7 + count));
      return /^0*$/.test(epc) ? "" : epc;
    }
  }

  for (
    let i = 0;
    i <= buffer.length - LEGACY_HEADER.length;
    i++
  ) {
    if (!LEGACY_HEADER.every(
      (byte, index) => buffer[i + index] === byte
    )) continue;

    if (buffer.length - i < 22) continue;

    const epc = toHex(buffer.slice(i + 7, i + 19));

    if (epc && !/^0+$/.test(epc)) {
      return epc;
    }
  }

  return null;
}

// SCAN RFID
export async function scanRFID(timeoutMs = 5000, mode = "xerafy") {
  if (scanning || writing || readingInfo) {
    throw new Error("Reader sedang digunakan.");
  }

  scanning = true;

  let reader = null;
  let writer = null;
  let readTask = null;
  let writeTask = Promise.resolve();
  let retryTimer = null;
  let timeoutTimer = null;
  let buffer = [];
  let stopped = false;
  let finished = false;
  let writePending = false;

  let resolveResult;
  let resolveDone;

  const result = new Promise(resolve => {
    resolveResult = resolve;
  });

  scanDone = new Promise(resolve => {
    resolveDone = resolve;
  });

  const finish = value => {
    if (finished) return;

    finished = true;
    stopped = true;

    clearInterval(retryTimer);
    clearTimeout(timeoutTimer);

    resolveResult(value ?? null);

    if (reader) {
      reader.cancel().catch(() => {});
    }
  };

  scanStop = () => finish(null);

  try {
    await connectRFIDReader();

    if (!port.readable || !port.writable) {
      throw new Error("Port RFID belum siap.");
    }

    reader = port.readable.getReader();
    writer = port.writable.getWriter();

    const sendInventory = () => {
      if (stopped || writePending) return;

      writePending = true;

      writeTask = (async () => {
        try {
          await writer.write(INVENTORY);
          console.log("[RFID SCAN] Inventory dikirim.");
        } catch (error) {
          console.error("[RFID SCAN] TX error:", error);
          finish(null);
        } finally {
          writePending = false;
        }
      })();
    };

    sendInventory();

    retryTimer = setInterval(sendInventory, 500);

    timeoutTimer = setTimeout(() => {
      console.log("[RFID SCAN] Timeout.");
      finish(null);
    }, timeoutMs);

    readTask = (async () => {
      try {
        while (!stopped) {
          const { value, done } = await reader.read();

          if (done || stopped) break;
          if (!value?.length) continue;

          console.log("[RFID SCAN] RX:", toHex(value));

          buffer.push(...value);

          const epc = parseInventory(buffer);

          if (epc !== null) {
            console.log("[RFID SCAN] EPC:", epc || "(kosong)");
            finish(epc);
            break;
          }

          if (buffer.length > 256) {
            buffer = buffer.slice(-64);
          }
        }
      } catch (error) {
        if (!stopped) {
          console.error("[RFID SCAN] RX error:", error);
          finish(null);
        }
      }
    })();

    return await result;

  } catch (error) {
    console.error("[RFID SCAN] Error:", error);
    throw error;

  } finally {
    stopped = true;

    clearInterval(retryTimer);
    clearTimeout(timeoutTimer);

    if (reader) {
      try {
        await reader.cancel();
      } catch {}
    }

    try {
      await writeTask;
    } catch {}

    try {
      await readTask;
    } catch {}

    try {
      reader?.releaseLock();
    } catch {}

    try {
      writer?.releaseLock();
    } catch {}

    scanning = false;
    scanStop = null;

    resolveDone();

    console.log("[RFID SCAN] Stream berhasil dilepas.");
  }
}

export const scanXerafy = timeoutMs =>
  scanRFID(timeoutMs ?? 5000, "xerafy");

export const scanSticker = timeoutMs =>
  scanRFID(timeoutMs ?? 5000, "sticker");

// STOP SCAN
export async function stopRFIDScan() {
  if (!scanning) return true;

  console.log("[RFID] Menghentikan scan...");

  scanStop?.();

  await scanDone;

  console.log("[RFID] Scan berhasil dihentikan.");

  return true;
}

// DISCONNECT
export async function disconnectRFIDReader() {
  if (writing || readingInfo) {
    throw new Error("Reader sedang digunakan.");
  }

  if (scanning) {
    await stopRFIDScan();
  }

  if (!port) return true;

  if (port.readable?.locked || port.writable?.locked) {
    throw new Error("Stream masih terkunci.");
  }

  await port.close();
  port = null;

  console.log("[RFID] Reader berhasil disconnect.");

  return true;
}

// PARSE RESPONS WRITE
function findWriteResponse(buffer) {
  for (let i = 0; i <= buffer.length - 6; i++) {
    if (
      buffer[i] !== 0x05 ||
      buffer[i + 1] !== 0x00 ||
      buffer[i + 2] !== 0x03
    ) continue;

    const frame = buffer.slice(i, i + 6);

    const receivedCRC =
      frame[4] | (frame[5] << 8);

    if (receivedCRC !== crc16(frame.slice(0, 4))) {
      continue;
    }

    return {
      frame,
      status: frame[3],
    };
  }

  return null;
}

// MEMBACA ACK WRITE

async function readWriteResponse(reader, timeoutMs = 5000) {
  let buffer = [];
  let timer;
  let timedOut = false;

  const readTask = (async () => {
    while (true) {
      const { value, done } = await reader.read();

      if (done) {
        throw new Error("Stream terputus sebelum ACK WRITE diterima.");
      }

      if (!value?.length) continue;

      console.log("[WRITE] RX:", toHex(value));

      buffer.push(...value);

      const response = findWriteResponse(buffer);

      if (response) return response;

      if (buffer.length > 512) {
        buffer = buffer.slice(-64);
      }
    }
  })();

  try {
    return await Promise.race([
      readTask,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new Error("Timeout menunggu ACK WRITE."));
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);

    if (timedOut) {
      try {
        await reader.cancel();
      } catch {}

      try {
        await readTask;
      } catch {}
    }
  }
}


// WRITE EPC


export async function writeRFID(
  newValue,
  oldValue,
  timeoutMs = 3000
) {
  if (scanning || writing || readingInfo) {
    throw new Error("Reader sedang digunakan.");
  }

  if (!oldValue) {
    throw new Error("EPC lama tidak ditemukan.");
  }

  const started = performance.now();

  const oldEpc = toHex(encodeEPC(oldValue));
  const newEpc = toHex(encodeEPC(newValue));
  const frame = buildWriteEPCFrame(newValue);

  writing = true;

  let reader = null;
  let writer = null;
  let responseTask = null;
  let responseReceived = false;
  let timeoutId = null;

  try {
    await connectRFIDReader();

    if (port.readable.locked || port.writable.locked) {
      throw new Error("Stream masih digunakan proses lain.");
    }

    reader = port.readable.getReader();
    writer = port.writable.getWriter();

    console.log("[WRITE] EPC lama:", oldEpc);
    console.log("[WRITE] EPC baru:", newEpc);
    console.log("[WRITE] TX:", toHex(frame));

    // Mulai membaca ACK sebelum mengirim perintah.
    responseTask = readWriteResponse(reader, timeoutMs);

    await writer.write(frame);

    console.log("[WRITE] Perintah terkirim.");

    const response = await Promise.race([
      responseTask,
      new Promise((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("WRITE timeout.")),
          timeoutMs
        );
      }),
    ]);

    responseReceived = true;

    console.log("[WRITE] ACK:", toHex(response.frame));
    console.log("[WRITE] Status:", response.status.toString(16));

    if (response.status === 0xfa) {
      throw new Error("WRITE gagal (FA): komunikasi dengan tag gagal.");
    }

    if (response.status === 0xfb) {
      throw new Error("WRITE gagal (FB): tag tidak ditemukan.");
    }

    if (response.status !== 0x00) {
      throw new Error(
        `WRITE gagal. Status: 0x${response.status
          .toString(16)
          .toUpperCase()}`
      );
    }

    return {
      success: true,
      acknowledged: true,
      verified: false,
      oldEpc,
      epc: newEpc,
    };

  } finally {
    clearTimeout(timeoutId);

    if (reader) {
      if (responseReceived) {
        try {
          reader.releaseLock();
        } catch {}
      } else {
        // Jangan menunggu cancel agar proses tidak tertahan.
        reader.cancel().then(
          () => {
            try {
              reader.releaseLock();
            } catch {}
          },
          () => {}
        );
      }
    }

    try {
      writer?.releaseLock();
    } catch {}

    writing = false;

    console.log(
      `[WRITE] Durasi: ${(
        (performance.now() - started) / 1000
      ).toFixed(2)} detik`
    );
  }
}


// READER INFO
export async function getRFIDReaderInfo() {
  if (scanning || writing || readingInfo) {
    throw new Error("Reader sedang digunakan.");
  }

  readingInfo = true;

  let reader = null;
  let writer = null;
  let responseTask = null;

  try {
    await connectRFIDReader();

    if (port.readable.locked || port.writable.locked) {
      throw new Error("Stream masih terkunci.");
    }

    reader = port.readable.getReader();
    writer = port.writable.getWriter();

    const packet = [0x04, 0x00, 0x21];
    const crc = crc16(packet);

    packet.push(crc & 0xff, crc >>> 8);

    responseTask = (async () => {
      let buffer = [];

      while (true) {
        const { value, done } = await reader.read();

        if (done) {
          throw new Error("Koneksi reader terputus.");
        }

        if (!value?.length) continue;

        buffer.push(...value);

        if (buffer.length < 4) continue;

        const length = buffer[0] + 1;

        if (buffer.length < length) continue;

        const frame = buffer.slice(0, length);

        const received =
          frame[length - 2] |
          (frame[length - 1] << 8);

        if (
          frame[2] !== 0x21 ||
          crc16(frame.slice(0, -2)) !== received
        ) {
          throw new Error("Respons informasi reader tidak valid.");
        }

        if (frame[3] !== 0x00) {
          throw new Error("Gagal membaca informasi reader.");
        }

        return frame;
      }
    })();

    await writer.write(new Uint8Array(packet));

    const frame = await responseTask;

    return {
      version: `${frame[4]}.${frame[5]}`,
      type: frame[6],
      protocol: frame[7],
      maxFrequency: frame[8],
      minFrequency: frame[9],
      power: frame[10],
      scanTime: frame[11],
    };

  } finally {
    if (responseTask) {
      try {
        await responseTask;
      } catch {}
    }

    try {
      writer?.releaseLock();
    } catch {}

    try {
      reader?.releaseLock();
    } catch {}

    readingInfo = false;
  }
}

export function isRFIDConnected() {
  return Boolean(port?.readable && port?.writable);
}

export function isRFIDScanning() {
  return scanning;
}
