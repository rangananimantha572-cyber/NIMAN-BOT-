import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  downloadMediaMessage
} from '@whiskeysockets/baileys';

import pino from 'pino';
import fs from 'fs';

const msgStore = new Map();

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
      if (!msg.message) continue;

      const jid = msg.key.remoteJid;

      // Auto status seen + react
      if (jid === 'status@broadcast') {
        if (!msg.key.fromMe) {
          try {
            await sock.readMessages([msg.key]);

            await sock.sendMessage(
              'status@broadcast',
              { react: { text: '❤️', key: msg.key } },
              { statusJidList: [msg.key.participant] }
            );

            console.log('Status seen:', msg.key.participant);
          } catch (e) {
            console.log('Status error:', e.message);
          }
        }
        continue;
      }

      const body =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text || '';

      const text = body.trim().toLowerCase();

      // Anti Delete - message eka save karanawa
      if (!msg.key.fromMe && !msg.message.protocolMessage) {
        msgStore.set(msg.key.id, msg);
        if (msgStore.size > 500) {
          msgStore.delete(msgStore.keys().next().value);
        }
      }

      // Delete karapu message eka allanawa
      const protocol = msg.message.protocolMessage;
      if (protocol?.type === 0) {
        const deleted = msgStore.get(protocol.key.id);
        if (deleted) {
          const me = sock.user.id.split(':')[0] + '@s.whatsapp.net';
          const sender = (deleted.key.participant || deleted.key.remoteJid).split('@')[0];
          const delText =
            deleted.message.conversation ||
            deleted.message.extendedTextMessage?.text ||
            deleted.message.imageMessage?.caption ||
            deleted.message.videoMessage?.caption || '';

          try {
            if (deleted.message.imageMessage || deleted.message.videoMessage) {
              const buffer = await downloadMediaMessage(deleted, 'buffer', {});
              const caption = `🗑️ *ANTI DELETE*\n👤 ${sender}\n💬 ${delText}`;
              if (deleted.message.imageMessage) {
                await sock.sendMessage(me, { image: buffer, caption });
              } else {
                await sock.sendMessage(me, { video: buffer, caption });
              }
            } else if (delText) {
              await sock.sendMessage(me, {
                text: `🗑️ *ANTI DELETE*\n👤 ${sender}\n💬 ${delText}`
              });
            }
          } catch (e) {
            console.log('Anti delete error:', e.message);
          }
          msgStore.delete(protocol.key.id);
        }
        continue;
      }

      // TikTok / Facebook / YouTube Downloader
      const link = body.match(/https?:\/\/\S+/)?.[0];

      if (link && /(tiktok\.com|facebook\.com|fb\.watch|youtube\.com|youtu\.be)/.test(link)) {
        await sock.sendMessage(jid, { text: '⏳ Download karanawa...' });

        try {
          let api;
          if (link.includes('tiktok.com')) {
            api = 'https://api.siputzx.my.id/api/d/douyin?url=' + encodeURIComponent(link);
          } else if (link.includes('facebook.com') || link.includes('fb.watch')) {
            api = 'https://api.siputzx.my.id/api/d/facebook?url=' + encodeURIComponent(link);
          } else {
            api = 'https://api.siputzx.my.id/api/d/ytmp4?url=' + encodeURIComponent(link);
          }

          const json = await (await fetch(api)).json();
          console.log('Download API:', JSON.stringify(json).slice(0, 500));

          const findVideo = (o) => {
            if (!o || typeof o !== 'object') return null;
            for (const v of Object.values(o)) {
              if (typeof v === 'string' && v.startsWith('http') && (v.includes('.mp4') || v.includes('video'))) return v;
              const f = findVideo(v);
              if (f) return f;
            }
            return null;
          };

          const videoUrl = findVideo(json.data || json);

          if (!videoUrl) {
            await sock.sendMessage(jid, { text: '❌ Me link eka download karanna ba' });
          } else {
            await sock.sendMessage(jid, {
              video: { url: videoUrl },
              caption: '✅ Downloaded by NIMAN BOT'
            });
          }
        } catch (e) {
          await sock.sendMessage(jid, { text: '❌ Error: ' + e.message });
        }
        continue;
      }

      // AI Chat
      if (text.startsWith('.ai ') || text.startsWith('!ai ')) {
        const question = body.slice(4).trim();

        if (!question) {
          await sock.sendMessage(jid, { text: 'Prashnayak ahanna. Udaharanayak: .ai kohomada inne?' });
          continue;
        }

        await sock.sendMessage(jid, { text: '🤖 Hithanawa...' });

        try {
          const res = await fetch(
            'https://text.pollinations.ai/' +
            encodeURIComponent('Answer in Sinhala. ' + question)
          );
          const answer = await res.text();

          await sock.sendMessage(jid, {
            text: '🤖 *NIMAN AI*\n\n' + answer
          });
        } catch (e) {
          await sock.sendMessage(jid, { text: '❌ AI error: ' + e.message });
        }
        continue;
      }

      if (text === 'status save' || text === '!save') {
        const ctx = msg.message.extendedTextMessage?.contextInfo;

        if (!ctx?.quotedMessage) {
          await sock.sendMessage(jid, {
            text: 'Status ekata reply karala status save kiyala ewanna'
          });
          continue;
        }

        try {
          const buffer = await downloadMediaMessage(
            {
              key: {
                remoteJid: ctx.remoteJid || jid,
                id: ctx.stanzaId,
                participant: ctx.participant
              },
              message: ctx.quotedMessage
            },
            'buffer',
            {}
          );

          if (ctx.quotedMessage.imageMessage) {
            await sock.sendMessage(jid, {
              image: buffer,
              caption: 'Saved ✅'
            });
          } else if (ctx.quotedMessage.videoMessage) {
            await sock.sendMessage(jid, {
              video: buffer,
              caption: 'Saved ✅'
            });
          } else {
            await sock.sendMessage(jid, {
              text: 'Me status eka save karanna ba'
            });
          }
        } catch (e) {
          await sock.sendMessage(jid, {
            text: 'Save karanna bari una: ' + e.message
          });
        }
        continue;
      }

      if (text === '!menu' || text === '.menu') {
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
5. Anti Delete

🤖 AI MENU

6. .ai - AI Chat

ℹ️ BOT INFORMATION

7. Bot Info
8. Ping

╰━━━━━━━━━━━━━━━━━━╯

⚡ POWERED BY NIMA_OFC`
        });
      }

      if (text === '!ping' || text === '.ping') {
        await sock.sendMessage(jid, {
          text: '🤖 NIMAN BOT is Online! ✅'
        });
      }
    }
  });
}

startBot().catch(console.error);
