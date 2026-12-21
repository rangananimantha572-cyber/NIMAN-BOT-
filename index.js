import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState
} from '@whiskeysockets/baileys';

import pino from 'pino';
import fs from 'fs';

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

  if (!sock.authState.creds.registered) {
    const number = process.env.PAIRING_NUMBER;
    if (number) {
      setTimeout(async () => {
        try {
          const code = await sock.requestPairingCode(number);
          console.log('PAIRING CODE:', code);
        } catch (e) {
          console.log('Pairing error:', e);
        }
      }, 3000);
    } else {
      console.log('PAIRING_NUMBER set karala na');
    }
  }

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;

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
          image: fs.readFileSync('./IMG-20261222-WA3568.jpg'),
          caption: `╭━━〔 🤖 NIMAN BOT 〕━━╮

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

⚡ POWERED BY NIMA OFC`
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
