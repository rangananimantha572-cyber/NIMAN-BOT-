
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState
} from '@whiskeysockets/baileys';

import qrcode from 'qrcode-terminal';
import pino from 'pino';

async function startBot() {
  const { state, saveCreds } =
    await useMultiFileAuthState('./auth_info');

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    markOnlineOnConnect: false,
    syncFullHistory: false
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      qrcode.generate(qr, { small: true });
    }

    if (connection === 'open') {
      console.log('NIMAN BOT CONNECTED!');
    }

    if (connection === 'close') {
      if (
        lastDisconnect?.error?.output?.statusCode !==
        DisconnectReason.loggedOut
      ) {
        startBot();
      }
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;

    for (const msg of messages) {
      if (!msg.message || msg.key.fromMe) continue;

      const jid = msg.key.remoteJid;

      const body =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text || '';

      if (body.trim().toLowerCase() === '!menu') {
        await sock.sendMessage(jid, {
          text: `╭━━〔 🤖 NIMAN BOT 〕━━╮

👋 Welcome to NIMAN BOT!

📥 DOWNLOAD MENU

1. YouTube Downloader
2. Facebook Downloader
3. TikTok Downloader

📱 WHATSAPP TOOLS

4. Status Saver
5. Status Viewer

ℹ️ BOT INFORMATION

6. Bot Info
7. Ping

╰━━━━━━━━━━━━━━━━━━╯

⚡ POWERED BY NIMAN`
        });
      }

      if (body.trim().toLowerCase() === '!ping') {
        await sock.sendMessage(jid, {
          text: '🤖 NIMAN BOT is Online! ✅'
        });
      }
    }
  });
}

startBot().catch(console.error);
