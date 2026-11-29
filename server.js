const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { WebcastPushConnection } = require('tiktok-live-connector');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

let tiktokConnection = null;
const userTeams = new Map(); // İzleyicilerin seçtiği takımları hafızada tutar

function detectTeam(text) {
    const t = text.toUpperCase();
    if (t.includes('BJK') || t.includes('BEŞİKTAŞ') || t.includes('BESIKTAS') || t.includes('KARTAL')) return 'BJK';
    if (t.includes('GS') || t.includes('GALATASARAY') || t.includes('CIMBOM') || t.includes('ASLAN')) return 'GS';
    if (t.includes('FB') || t.includes('FENERBAHÇE') || t.includes('FENERBAHCE') || t.includes('KANARYA')) return 'FB';
    if (t.includes('TS') || t.includes('TRABZON') || t.includes('TRABZONSPOR') || t.includes('FIRTINA')) return 'TS';
    return null;
}

io.on('connection', (socket) => {
    socket.on('connectTikTok', (username) => {
        if (tiktokConnection) {
            tiktokConnection.disconnect();
        }
        const cleanUser = username.replace('@', '').trim();
        tiktokConnection = new WebcastPushConnection(cleanUser);

        tiktokConnection.connect().then(state => {
            socket.emit('status', { connected: true, msg: `@${cleanUser} yayınına bağlandı!` });
        }).catch(err => {
            socket.emit('status', { connected: false, msg: `Bağlantı hatası: Yayın açık mı? (${err.message})` });
        });

        tiktokConnection.on('chat', (data) => {
            const team = detectTeam(data.comment);
            if (team) {
                userTeams.set(data.uniqueId, team);
                io.emit('gameAction', {
                    type: 'chat',
                    team: team,
                    user: data.nickname,
                    avatar: data.profilePictureUrl
                });
            }
        });

        tiktokConnection.on('gift', (data) => {
            if (data.giftType === 1 && !data.repeatEnd) return; // Seri hediyelerde bitişi bekle
            const team = userTeams.get(data.uniqueId);
            const diamonds = (data.diamondCount || 1) * (data.repeatCount || 1);
            
            if (team) {
                io.emit('gameAction', {
                    type: 'gift',
                    team: team,
                    diamonds: diamonds,
                    giftName: data.giftName,
                    user: data.nickname,
                    avatar: data.profilePictureUrl
                });
            } else {
                io.emit('needTeam', { user: data.nickname, diamonds: diamonds });
            }
        });

        tiktokConnection.on('like', (data) => {
            const team = userTeams.get(data.uniqueId);
            if (team) {
                io.emit('gameAction', { type: 'like', team: team });
            }
        });
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Sunucu ${PORT} portunda çalışıyor`));
