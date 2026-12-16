import net from 'node:net';
import tls from 'node:tls';
import config from '../core/config.js';

function formatRupiah(amount) {
  return `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Mengirim satu perintah SMTP dan menunggu kode respons 3-digit (termasuk multiline).
 */
function createSmtpSession(socket) {
  let buffer = '';
  let waiter = null;

  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    if (!waiter) return;

    const lines = buffer.split(/\r?\n/);
    // Pastikan baris terakhir selesai (atau buffer diakhiri newline)
    if (!buffer.endsWith('\n')) return;

    // Cari baris respons terakhir yang berformat "XYZ ..." (bukan "XYZ-...")
    for (let i = lines.length - 2; i >= 0; i -= 1) {
      const line = lines[i];
      if (/^\d{3} /.test(line)) {
        const response = buffer;
        buffer = '';
        const { resolve } = waiter;
        waiter = null;
        resolve({ code: Number(line.slice(0, 3)), text: response });
        return;
      }
    }
  });

  const readResponse = () =>
    new Promise((resolve, reject) => {
      if (waiter) {
        reject(new Error('SMTP reader busy'));
        return;
      }
      waiter = { resolve, reject };
      socket.once('error', (err) => {
        if (waiter) {
          const w = waiter;
          waiter = null;
          w.reject(err);
        }
      });
    });

  const sendCommand = async (cmd, expectedCodes) => {
    const responsePromise = readResponse();
    socket.write(`${cmd}\r\n`);
    const res = await responsePromise;
    if (expectedCodes && !expectedCodes.includes(res.code)) {
      throw new Error(`SMTP error (${res.code}) for "${cmd.split(' ')[0]}": ${res.text.trim()}`);
    }
    return res;
  };

  return { readResponse, sendCommand };
}

async function sendViaSmtp({ host, port, secure, user, pass, from, to, subject, html, text }) {
  return new Promise((resolve, reject) => {
    let socket = secure
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });

    const timeout = setTimeout(() => {
      socket.destroy();
      reject(new Error('SMTP connection timeout'));
    }, 15000);

    const run = async () => {
      try {
        let session = createSmtpSession(socket);
        const greeting = await session.readResponse();
        if (greeting.code !== 220) {
          throw new Error(`Unexpected SMTP greeting: ${greeting.text}`);
        }

        await session.sendCommand('EHLO esbe-cash-recap.local', [250]);

        if (!secure) {
          await session.sendCommand('STARTTLS', [220]);
          socket = tls.connect({ socket, servername: host });
          session = createSmtpSession(socket);
          await session.sendCommand('EHLO esbe-cash-recap.local', [250]);
        }

        await session.sendCommand('AUTH LOGIN', [334]);
        await session.sendCommand(Buffer.from(user, 'utf8').toString('base64'), [334]);
        await session.sendCommand(Buffer.from(pass, 'utf8').toString('base64'), [235]);

        const fromAddr = (from.match(/<([^>]+)>/)?.[1] || user).trim();
        await session.sendCommand(`MAIL FROM:<${fromAddr}>`, [250]);
        await session.sendCommand(`RCPT TO:<${to}>`, [250, 251]);
        await session.sendCommand('DATA', [354]);

        const boundary = `----esbe-${Date.now().toString(16)}`;
        const message = [
          `From: ${from || fromAddr}`,
          `To: ${to}`,
          `Subject: ${subject}`,
          'MIME-Version: 1.0',
          `Content-Type: multipart/alternative; boundary="${boundary}"`,
          '',
          `--${boundary}`,
          'Content-Type: text/plain; charset=UTF-8',
          'Content-Transfer-Encoding: 8bit',
          '',
          text,
          '',
          `--${boundary}`,
          'Content-Type: text/html; charset=UTF-8',
          'Content-Transfer-Encoding: 8bit',
          '',
          html,
          '',
          `--${boundary}--`,
          '.',
        ].join('\r\n');

        await session.sendCommand(message, [250]);
        await session.sendCommand('QUIT', [221]);
        clearTimeout(timeout);
        socket.end();
        resolve({ sent: true });
      } catch (err) {
        clearTimeout(timeout);
        socket.destroy();
        reject(err);
      }
    };

    socket.once('connect', run);
    socket.once('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
}

/**
 * Service pengiriman email notifikasi ke Owner saat sesi shift ditutup.
 */
class EmailService {
  /**
   * Mengirim notifikasi tutup sesi ke email Owner dengan link ke aplikasi web.
   */
  async sendShiftClosedNotification({
    to = config.owner.email,
    shift,
    trxDate,
    employeeName,
    totalIncome = 0,
    totalExpense = 0,
    netCash = 0,
    transactionCount = 0,
    appUrl = config.server.frontendUrl,
  }) {
    const recipient = String(to || '').trim();
    if (!recipient) {
      return { sent: false, reason: 'NO_RECIPIENT' };
    }

    const { host, port, secure, user, pass, from } = config.smtp;
    if (!host || !user || !pass) {
      console.warn(
        `[EmailService] SMTP belum dikonfigurasi. Notifikasi tutup sesi ke ${recipient} dilewati.`,
      );
      return { sent: false, reason: 'SMTP_NOT_CONFIGURED' };
    }

    const shiftLabel = shift === 'siang' ? 'Shift Siang' : 'Shift Pagi';
    const webLink = String(appUrl || 'http://localhost:5173').replace(/\/+$/, '');
    const subject = `[Esbe Cash Recap] ${shiftLabel} (${trxDate}) Usai - Kas Bersih ${formatRupiah(netCash)}`;

    const text = [
      `Halo Pemilik Esbe Cash Recap,`,
      '',
      `${shiftLabel} tanggal ${trxDate} telah ditutup oleh ${employeeName || 'Karyawan'}.`,
      `Jumlah transaksi: ${transactionCount}`,
      `Total pemasukan: ${formatRupiah(totalIncome)}`,
      `Total pengeluaran: ${formatRupiah(totalExpense)}`,
      `Pendapatan bersih: ${formatRupiah(netCash)}`,
      '',
      `Buka aplikasi web untuk melihat detail rekap & unduh CSV:`,
      webLink,
    ].join('\n');

    const html = `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;border-radius:12px;color:#0f172a;">
        <div style="background:#1d4ed8;color:#ffffff;padding:18px 22px;border-radius:10px 10px 0 0;">
          <h2 style="margin:0;font-size:18px;">Sesi ${escapeHtml(shiftLabel)} Telah Usai</h2>
          <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">Esbe Cash Recap · ${escapeHtml(trxDate)}</p>
        </div>
        <div style="background:#ffffff;padding:22px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 10px 10px;">
          <p style="margin:0 0 14px;font-size:14px;">
            Karyawan <strong>${escapeHtml(employeeName || 'Karyawan')}</strong> telah menutup <strong>${escapeHtml(shiftLabel)}</strong>.
          </p>
          <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:18px;">
            <tr>
              <td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Jumlah Transaksi</td>
              <td style="padding:8px 0;text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">${transactionCount} transaksi</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Total Pemasukan</td>
              <td style="padding:8px 0;text-align:right;font-weight:600;color:#059669;border-bottom:1px solid #f1f5f9;">+ ${escapeHtml(formatRupiah(totalIncome))}</td>
            </tr>
            <tr>
              <td style="padding:8px 0;color:#64748b;border-bottom:1px solid #f1f5f9;">Total Pengeluaran</td>
              <td style="padding:8px 0;text-align:right;font-weight:600;color:#dc2626;border-bottom:1px solid #f1f5f9;">- ${escapeHtml(formatRupiah(totalExpense))}</td>
            </tr>
            <tr>
              <td style="padding:10px 0;font-weight:700;">Pendapatan Bersih</td>
              <td style="padding:10px 0;text-align:right;font-weight:700;font-size:16px;color:#1d4ed8;">${escapeHtml(formatRupiah(netCash))}</td>
            </tr>
          </table>
          <a href="${escapeHtml(webLink)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-size:14px;font-weight:600;">
            Buka Riwayat Rekap di Web
          </a>
        </div>
      </div>
    `;

    return sendViaSmtp({
      host,
      port,
      secure,
      user,
      pass,
      from: from || user,
      to: recipient,
      subject,
      html,
      text,
    });
  }
}

export default EmailService;
