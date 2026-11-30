/**
 * UNO!™ Multiplayer Client
 * - WebRTC Audio Mesh Network giữa 4 người chơi (Peer-to-Peer Voice Chat).
 * - Room Text Chat thời gian thực.
 * - Đồng bộ bài UNO thời gian thực qua WebSocket.
 */

class SoundFX {
    constructor() {
        this.ctx = null;
        this.enabled = true;
    }
    init() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) this.ctx = new AudioCtx();
        }
    }
    playCard() {
        if (!this.enabled) return;
        this.init();
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(320, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(700, this.ctx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.3, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.08);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.08);
    }
    drawCard() {
        if (!this.enabled) return;
        this.init();
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(200, this.ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(120, this.ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.25, this.ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.01, this.ctx.currentTime + 0.1);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.1);
    }
    shoutUno() {
        if (!this.enabled) return;
        this.init();
        if (!this.ctx) return;
        const freqs = [392, 523, 659, 784];
        freqs.forEach((f, i) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(f, this.ctx.currentTime + i * 0.06);
            gain.gain.setValueAtTime(0.2, this.ctx.currentTime + i * 0.06);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + i * 0.06 + 0.15);
            osc.start(this.ctx.currentTime + i * 0.06);
            osc.stop(this.ctx.currentTime + i * 0.06 + 0.15);
        });
    }
    penalty() {
        if (!this.enabled) return;
        this.init();
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(180, this.ctx.currentTime);
        osc.frequency.linearRampToValueAtTime(90, this.ctx.currentTime + 0.3);
        gain.gain.setValueAtTime(0.4, this.ctx.currentTime);
        gain.gain.linearRampToValueAtTime(0.01, this.ctx.currentTime + 0.3);
        osc.start();
        osc.stop(this.ctx.currentTime + 0.3);
    }
    victory() {
        if (!this.enabled) return;
        this.init();
        if (!this.ctx) return;
        const notes = [523, 659, 784, 1046];
        notes.forEach((freq, idx) => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.connect(gain);
            gain.connect(this.ctx.destination);
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, this.ctx.currentTime + idx * 0.12);
            gain.gain.setValueAtTime(0.35, this.ctx.currentTime + idx * 0.12);
            gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + idx * 0.12 + 0.4);
            osc.start(this.ctx.currentTime + idx * 0.12);
            osc.stop(this.ctx.currentTime + idx * 0.12 + 0.4);
        });
    }
}

class UnoMultiplayerApp {
    constructor() {
        this.sfx = new SoundFX();
        this.ws = null;
        this.gameState = null;
        this.myIndex = null;
        this.myId = null;
        this.playerName = localStorage.getItem('uno_name') || 'Người chơi ' + Math.floor(Math.random() * 900 + 100);
        this.playerAvatar = 'seed' + Math.floor(Math.random() * 1000);

        // Voice WebRTC state
        this.localStream = null;
        this.isMicOn = false;
        this.peerConnections = {}; // target_id -> RTCPeerConnection
        this.rtcConfig = {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' }
            ]
        };

        this.initDom();
        this.connectWebSocket();
    }

    initDom() {
        // Lobby
        this.lobbyModal = document.getElementById('lobby-modal');
        this.inputPlayerName = document.getElementById('input-player-name');
        this.inputPlayerName.value = this.playerName;
        this.btnCreateRoom = document.getElementById('btn-create-room');
        this.inputRoomCode = document.getElementById('input-room-code');
        this.btnJoinRoom = document.getElementById('btn-join-room');

        // Waiting Room
        this.waitingModal = document.getElementById('waiting-modal');
        this.waitRoomCode = document.getElementById('wait-room-code');
        this.waitingPlayerList = document.getElementById('waiting-player-list');
        this.btnHostStart = document.getElementById('btn-host-start');
        this.waitingNotice = document.getElementById('waiting-notice');

        // Game arena HUD
        this.lblRoomCode = document.getElementById('lbl-room-code');
        this.eventBanner = document.getElementById('event-banner');
        this.turnAnnouncer = document.getElementById('turn-announcer');
        this.deckCounter = document.getElementById('deck-counter');
        this.drawDeck = document.getElementById('draw-deck');
        this.discardDeck = document.getElementById('discard-deck');
        this.activeColorAura = document.getElementById('active-color-aura');
        this.colorNameText = document.getElementById('color-name-text');
        this.rotationRing = document.getElementById('rotation-ring');

        // Bottom human controls
        this.btnDraw = document.getElementById('btn-draw');
        this.btnPass = document.getElementById('btn-pass');
        this.btnShoutUno = document.getElementById('btn-shout-uno');
        this.humanHand = document.getElementById('hand-0');

        // Modals
        this.colorWheelModal = document.getElementById('color-wheel-modal');
        this.gameoverModal = document.getElementById('gameover-modal');
        this.btnBackLobby = document.getElementById('btn-back-lobby');
        this.rulesModal = document.getElementById('rules-modal');
        this.btnQuickRules = document.getElementById('btn-quick-rules');
        this.btnCloseRules = document.getElementById('btn-close-rules');
        this.btnSoundToggle = document.getElementById('btn-sound-toggle');
        this.btnLeaveRoom = document.getElementById('btn-leave-room');

        // Voice & Chat UI
        this.btnMicToggle = document.getElementById('btn-mic-toggle');
        this.btnToggleChat = document.getElementById('btn-toggle-chat');
        this.chatBadgeDot = document.getElementById('chat-badge-dot');
        this.chatFloatingPanel = document.getElementById('chat-floating-panel');
        this.btnCloseChat = document.getElementById('btn-close-chat');
        this.chatMessagesBox = document.getElementById('chat-messages-box');
        this.inputChatText = document.getElementById('input-chat-text');
        this.btnSendChat = document.getElementById('btn-send-chat');
        this.audioStreamsContainer = document.getElementById('audio-streams-container');

        // Bind events
        this.btnCreateRoom.addEventListener('click', () => this.createRoom());
        this.btnJoinRoom.addEventListener('click', () => this.joinRoom());
        this.btnHostStart.addEventListener('click', () => this.startGame());
        this.btnDraw.addEventListener('click', () => this.sendDraw());
        this.drawDeck.addEventListener('click', () => this.sendDraw());
        this.btnPass.addEventListener('click', () => this.sendPass());
        this.btnShoutUno.addEventListener('click', () => this.sendUnoShout());
        this.btnBackLobby.addEventListener('click', () => location.reload());
        this.btnLeaveRoom.addEventListener('click', () => location.reload());

        this.btnQuickRules.addEventListener('click', () => this.rulesModal.classList.add('show'));
        this.btnCloseRules.addEventListener('click', () => this.rulesModal.classList.remove('show'));
        this.btnSoundToggle.addEventListener('click', () => {
            this.sfx.enabled = !this.sfx.enabled;
            this.btnSoundToggle.innerHTML = this.sfx.enabled ? 
                '<i class="fa-solid fa-volume-high"></i>' : 
                '<i class="fa-solid fa-volume-xmark"></i>';
        });

        // Bật/tắt Mic
        this.btnMicToggle.addEventListener('click', () => this.toggleMicrophone());

        // Mở/đóng Chat
        this.btnToggleChat.addEventListener('click', () => {
            this.chatFloatingPanel.classList.toggle('open');
            this.chatBadgeDot.style.display = 'none';
        });
        this.btnCloseChat.addEventListener('click', () => {
            this.chatFloatingPanel.classList.remove('open');
        });
        this.btnSendChat.addEventListener('click', () => this.sendChatMessage());
        this.inputChatText.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this.sendChatMessage();
        });

        // Bắt lỗi UNO
        [1, 2, 3].forEach(slotIdx => {
            const btn = document.getElementById(`catch-btn-${slotIdx}`);
            if (btn) btn.addEventListener('click', () => this.sendCatchUno(slotIdx));
        });

        // Chọn màu Wild
        document.querySelectorAll('.wheel-quarter').forEach(q => {
            q.addEventListener('click', (e) => {
                const color = e.currentTarget.getAttribute('data-color');
                this.finishWildPlay(color);
            });
        });

        // Emotes
        document.querySelectorAll('.btn-emote').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const emo = e.target.getAttribute('data-emo');
                this.sendChatMessage(emo);
            });
        });
    }

    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        let wsUrl;
        if (window.location.port === '8080' || !window.location.port) {
            // Khi chạy trên Cloud hoặc server aiohttp single port
            wsUrl = `${protocol}//${window.location.host}/ws`;
        } else {
            wsUrl = `${protocol}//${window.location.hostname}:8080/ws`;
        }
        
        console.log("Đang kết nối WebSocket tới:", wsUrl);
        this.ws = new WebSocket(wsUrl);

        this.ws.onmessage = (event) => {
            const data = jsonParse(event.data);
            if (!data) return;

            if (data.type === 'game_state') {
                this.onGameStateUpdate(data);
            } else if (data.type === 'banner') {
                this.triggerBanner(data.msg);
            } else if (data.type === 'uno_shout') {
                this.sfx.shoutUno();
                this.triggerBanner(`📢 ${data.name} hô: "UNO!"`);
            } else if (data.type === 'chat') {
                this.appendChatMessage(data.sender, data.text);
            } else if (data.type === 'webrtc_signal') {
                this.handleWebRTCSignal(data.from_id, data.signal);
            } else if (data.type === 'webrtc_peer_left') {
                this.removePeerConnection(data.peer_id);
            } else if (data.type === 'error') {
                alert(data.msg);
            }
        };
    }

    // ================= WebRTC Voice Chat Logic =================
    async toggleMicrophone() {
        if (!this.isMicOn) {
            try {
                this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
                this.isMicOn = true;
                this.btnMicToggle.classList.add('active-mic');
                this.btnMicToggle.innerHTML = '<i class="fa-solid fa-microphone"></i>';
                this.triggerBanner("🎙️ Microphone đã bật! Mọi người có thể nghe bạn nói.");

                // Gửi cập nhật trạng thái mic cho server
                this.ws.send(JSON.stringify({ action: 'toggle_mic', mic_on: true }));

                // Bắt đầu kết nối Voice tới tất cả các bạn trong phòng
                this.initiateVoiceWithPeers();
            } catch (err) {
                console.error("Lỗi cấp quyền microphone:", err);
                alert("Không thể mở Micro! Vui lòng cho phép quyền truy cập Microphone trong trình duyệt của bạn.");
            }
        } else {
            // Tắt mic
            if (this.localStream) {
                this.localStream.getTracks().forEach(track => track.stop());
                this.localStream = null;
            }
            this.isMicOn = false;
            this.btnMicToggle.classList.remove('active-mic');
            this.btnMicToggle.innerHTML = '<i class="fa-solid fa-microphone-slash"></i>';
            this.triggerBanner("🔇 Microphone đã tắt.");

            this.ws.send(JSON.stringify({ action: 'toggle_mic', mic_on: false }));
        }
    }

    initiateVoiceWithPeers() {
        if (!this.gameState || !this.gameState.players) return;
        this.gameState.players.forEach(p => {
            if (p.id !== this.myId) {
                this.createPeerConnection(p.id, true);
            }
        });
    }

    createPeerConnection(targetId, isInitiator = false) {
        if (this.peerConnections[targetId]) return this.peerConnections[targetId];

        const pc = new RTCPeerConnection(this.rtcConfig);
        this.peerConnections[targetId] = pc;

        // Thêm audio tracks của bản thân vào peer nếu có
        if (this.localStream) {
            this.localStream.getAudioTracks().forEach(track => {
                pc.addTrack(track, this.localStream);
            });
        }

        // Nhận âm thanh từ người bạn
        pc.ontrack = (event) => {
            let audioEl = document.getElementById(`audio-peer-${targetId}`);
            if (!audioEl) {
                audioEl = document.createElement('audio');
                audioEl.id = `audio-peer-${targetId}`;
                audioEl.autoplay = true;
                this.audioStreamsContainer.appendChild(audioEl);
            }
            audioEl.srcObject = event.streams[0];
        };

        // Gửi ICE Candidate
        pc.onicecandidate = (event) => {
            if (event.candidate) {
                this.ws.send(JSON.stringify({
                    action: 'webrtc_signal',
                    target_id: targetId,
                    signal: { candidate: event.candidate }
                }));
            }
        };

        // Nếu là bên khởi tạo -> Tạo Offer
        if (isInitiator) {
            pc.createOffer().then(offer => {
                return pc.setLocalDescription(offer);
            }).then(() => {
                this.ws.send(JSON.stringify({
                    action: 'webrtc_signal',
                    target_id: targetId,
                    signal: { sdp: pc.localDescription }
                }));
            }).catch(console.error);
        }

        return pc;
    }

    async handleWebRTCSignal(fromId, signal) {
        let pc = this.peerConnections[fromId];
        if (!pc) {
            pc = this.createPeerConnection(fromId, false);
        }

        if (signal.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            if (signal.sdp.type === 'offer') {
                if (this.localStream) {
                    this.localStream.getAudioTracks().forEach(track => {
                        pc.addTrack(track, this.localStream);
                    });
                }
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                this.ws.send(JSON.stringify({
                    action: 'webrtc_signal',
                    target_id: fromId,
                    signal: { sdp: pc.localDescription }
                }));
            }
        } else if (signal.candidate) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            } catch (e) {
                console.error("Lỗi addIceCandidate:", e);
            }
        }
    }

    removePeerConnection(peerId) {
        if (this.peerConnections[peerId]) {
            this.peerConnections[peerId].close();
            delete this.peerConnections[peerId];
        }
        const audioEl = document.getElementById(`audio-peer-${peerId}`);
        if (audioEl) audioEl.remove();
    }

    // ================= Text Chat Logic =================
    sendChatMessage(customText = null) {
        const text = customText || this.inputChatText.value.trim();
        if (!text) return;

        this.ws.send(JSON.stringify({
            action: 'chat_message',
            text: text
        }));
        if (!customText) this.inputChatText.value = '';
    }

    appendChatMessage(sender, text) {
        const isMine = sender === this.playerName;
        const msgDiv = document.createElement('div');
        msgDiv.className = `chat-msg ${isMine ? 'mine' : ''}`;
        msgDiv.innerHTML = `<span class="sender-name">${sender}:</span> ${text}`;
        this.chatMessagesBox.appendChild(msgDiv);
        this.chatMessagesBox.scrollTop = this.chatMessagesBox.scrollHeight;

        // Nếu hộp chat đang đóng, hiện chấm đỏ thông báo
        if (!this.chatFloatingPanel.classList.contains('open') && !isMine) {
            this.chatBadgeDot.style.display = 'block';
        }
    }

    // ================= UNO Gameplay =================
    triggerBanner(msg) {
        this.eventBanner.textContent = msg;
        this.eventBanner.classList.add('show');
        clearTimeout(this.bannerTimer);
        this.bannerTimer = setTimeout(() => {
            this.eventBanner.classList.remove('show');
        }, 2500);
    }

    createRoom() {
        this.saveName();
        this.ws.send(JSON.stringify({
            action: 'create_room',
            name: this.playerName,
            avatar: this.playerAvatar
        }));
    }

    joinRoom() {
        this.saveName();
        const code = this.inputRoomCode.value.trim();
        if (!code) {
            alert("Vui lòng nhập mã phòng!");
            return;
        }
        this.ws.send(JSON.stringify({
            action: 'join_room',
            room_code: code,
            name: this.playerName,
            avatar: this.playerAvatar
        }));
    }

    saveName() {
        const val = this.inputPlayerName.value.trim();
        if (val) {
            this.playerName = val;
            localStorage.setItem('uno_name', val);
        }
    }

    startGame() {
        this.ws.send(JSON.stringify({ action: 'start_game' }));
    }

    sendDraw() {
        if (!this.isMyTurn() || this.gameState.has_drawn) return;
        this.sfx.drawCard();
        this.ws.send(JSON.stringify({ action: 'draw_card' }));
    }

    sendPass() {
        if (!this.isMyTurn() || !this.gameState.has_drawn) return;
        this.ws.send(JSON.stringify({ action: 'pass_turn' }));
    }

    sendUnoShout() {
        this.ws.send(JSON.stringify({ action: 'call_uno' }));
    }

    sendCatchUno(slotIdx) {
        const actualIdx = this.slotToPlayerIndex(slotIdx);
        if (actualIdx !== null) {
            this.ws.send(JSON.stringify({
                action: 'catch_uno',
                target_idx: actualIdx
            }));
        }
    }

    onGameStateUpdate(state) {
        this.gameState = state;
        this.myIndex = state.my_index;
        this.myId = state.my_id;

        this.lblRoomCode.textContent = state.room_code;
        this.waitRoomCode.textContent = state.room_code;

        if (!state.game_started) {
            this.lobbyModal.classList.remove('show');
            this.waitingModal.classList.add('show');
            this.renderWaitingRoom();
            return;
        }

        this.lobbyModal.classList.remove('show');
        this.waitingModal.classList.remove('show');

        if (state.winner) {
            this.sfx.victory();
            const title = document.getElementById('gameover-title');
            const desc = document.getElementById('gameover-desc');
            if (state.winner === this.playerName) {
                title.textContent = "🏆 BẠN ĐÃ CHIẾN THẮNG!";
                desc.textContent = "Xin chúc mừng, bạn đã đánh bại cả 3 người bạn của mình!";
            } else {
                title.textContent = `🎉 ${state.winner} ĐÃ CHIẾN THẮNG!`;
                desc.textContent = "Đối thủ đã hết bài trước. Hãy phục thù ở ván sau!";
            }
            this.gameoverModal.classList.add('show');
        }

        this.renderGameBoard();
    }

    renderWaitingRoom() {
        const players = this.gameState.players;
        this.waitingPlayerList.innerHTML = '';

        for (let i = 0; i < 4; i++) {
            const card = document.createElement('div');
            card.className = 'waiting-slot-card';

            if (i < players.length) {
                const p = players[i];
                card.classList.add('filled');
                card.innerHTML = `
                    <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=${p.avatar}" alt="Avatar">
                    <div>
                        <div class="waiting-slot-name">${p.name} ${i === this.myIndex ? '(Bạn)' : ''}</div>
                        ${i === 0 ? '<div class="waiting-slot-host">Chủ phòng 👑</div>' : ''}
                    </div>
                `;
            } else {
                card.innerHTML = `
                    <div style="width:36px;height:36px;border-radius:50%;background:#1e293b;display:flex;align-items:center;justify-content:center;color:#64748b;">
                        <i class="fa-solid fa-user-plus"></i>
                    </div>
                    <div class="waiting-slot-name" style="color:#64748b;">Chờ bạn vào...</div>
                `;
            }
            this.waitingPlayerList.appendChild(card);
        }

        if (this.myIndex === 0) {
            this.btnHostStart.style.display = 'block';
            this.btnHostStart.disabled = players.length < 2;
            this.waitingNotice.style.display = 'none';
        } else {
            this.btnHostStart.style.display = 'none';
            this.waitingNotice.style.display = 'block';
            this.waitingNotice.textContent = "Đang chờ chủ phòng bắt đầu ván...";
        }
    }

    isMyTurn() {
        return this.gameState && this.gameState.current_turn === this.myIndex;
    }

    getColorVietnamese(color) {
        const map = { red: 'Đỏ', blue: 'Xanh dương', green: 'Xanh lá', yellow: 'Vàng' };
        return map[color] || color;
    }

    renderGameBoard() {
        const state = this.gameState;

        this.deckCounter.textContent = state.deck_count;

        this.discardDeck.innerHTML = '';
        if (state.top_card) {
            this.discardDeck.appendChild(this.createCardElement(state.top_card, false));
        }

        this.activeColorAura.className = `active-color-aura ${state.active_color}`;
        this.colorNameText.textContent = this.getColorVietnamese(state.active_color);
        this.colorNameText.className = state.active_color;

        this.rotationRing.className = state.direction === 1 ? 'rotation-ring clockwise' : 'rotation-ring counter-clockwise';

        const curPlayer = state.players[state.current_turn];
        if (this.isMyTurn()) {
            this.turnAnnouncer.textContent = "🔥 LƯỢT CỦA BẠN! 🔥";
        } else {
            this.turnAnnouncer.textContent = `Lượt của: ${curPlayer ? curPlayer.name : '...'}`;
        }

        const myP = state.players[this.myIndex];
        this.renderPlayerSlot(0, myP);

        [1, 2, 3].forEach(slotIdx => {
            const pIdx = this.slotToPlayerIndex(slotIdx);
            const p = pIdx !== null ? state.players[pIdx] : null;
            this.renderPlayerSlot(slotIdx, p);
        });

        this.humanHand.innerHTML = '';
        if (myP && myP.hand) {
            myP.hand.forEach(card => {
                const playable = this.isMyTurn() && this.isCardPlayable(card);
                const cardEl = this.createCardElement(card, true, playable);
                if (playable) {
                    cardEl.addEventListener('click', () => this.handleCardClick(card));
                }
                this.humanHand.appendChild(cardEl);
            });
        }

        if (this.isMyTurn() && !state.winner) {
            this.btnDraw.disabled = state.has_drawn;
            this.btnPass.disabled = !state.has_drawn;

            if (myP.card_count === 2 && !myP.called_uno) {
                this.btnShoutUno.classList.add('active-shout');
                this.btnShoutUno.disabled = false;
            } else if (myP.card_count <= 2) {
                this.btnShoutUno.disabled = myP.called_uno;
                this.btnShoutUno.classList.remove('active-shout');
            } else {
                this.btnShoutUno.disabled = true;
                this.btnShoutUno.classList.remove('active-shout');
            }
        } else {
            this.btnDraw.disabled = true;
            this.btnPass.disabled = true;
            this.btnShoutUno.disabled = true;
            this.btnShoutUno.classList.remove('active-shout');
        }
    }

    slotToPlayerIndex(slotIdx) {
        const total = this.gameState.players.length;
        if (slotIdx >= total) return null;
        return (this.myIndex + slotIdx) % total;
    }

    renderPlayerSlot(slotIdx, p) {
        const slotEl = document.getElementById(`slot-${slotIdx}`);
        const nameEl = document.getElementById(`name-${slotIdx}`);
        const countEl = document.getElementById(`count-${slotIdx}`);
        const avatarEl = document.getElementById(`avatar-img-${slotIdx}`);
        const unoBubble = document.getElementById(`uno-bubble-${slotIdx}`);
        const catchBtn = document.getElementById(`catch-btn-${slotIdx}`);
        const handEl = document.getElementById(`hand-${slotIdx}`);
        const micStatus = document.getElementById(`mic-status-${slotIdx}`);

        if (!p) {
            if (nameEl) nameEl.textContent = 'Trống';
            if (countEl) countEl.textContent = '0';
            if (handEl && slotIdx !== 0) handEl.innerHTML = '';
            if (unoBubble) unoBubble.style.display = 'none';
            if (catchBtn) catchBtn.style.display = 'none';
            if (micStatus) micStatus.style.display = 'none';
            slotEl.classList.remove('active-turn');
            return;
        }

        if (nameEl) nameEl.textContent = slotIdx === 0 ? `${p.name} (Bạn)` : p.name;
        if (countEl) countEl.textContent = p.card_count;
        if (avatarEl) avatarEl.src = `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.avatar}`;

        // Cập nhật biểu tượng mic của từng người
        if (micStatus) {
            micStatus.style.display = 'flex';
            if (p.mic_on) {
                micStatus.className = 'mic-status-tag active';
                micStatus.innerHTML = '<i class="fa-solid fa-microphone"></i>';
            } else {
                micStatus.className = 'mic-status-tag';
                micStatus.innerHTML = '<i class="fa-solid fa-microphone-slash"></i>';
            }
        }

        if (this.gameState.current_turn === p.idx) {
            slotEl.classList.add('active-turn');
        } else {
            slotEl.classList.remove('active-turn');
        }

        if (unoBubble) {
            unoBubble.style.display = (p.card_count === 1 && p.called_uno) ? 'block' : 'none';
        }

        if (catchBtn && slotIdx !== 0) {
            catchBtn.style.display = (p.card_count === 1 && !p.called_uno) ? 'block' : 'none';
        }

        if (slotIdx !== 0 && handEl) {
            handEl.innerHTML = '';
            for (let i = 0; i < p.card_count; i++) {
                const back = document.createElement('div');
                back.className = 'uno-card card-back';
                back.innerHTML = `<div class="card-center-oval"><div class="uno-deck-logo">UNO</div></div>`;
                handEl.appendChild(back);
            }
        }
    }

    isCardPlayable(card) {
        const top = this.gameState.top_card;
        if (!top) return true;
        if (card.color === 'wild') return true;
        if (card.color === this.gameState.active_color) return true;
        if (card.value === top.value) return true;
        return false;
    }

    handleCardClick(card) {
        if (!this.isMyTurn() || !this.isCardPlayable(card)) return;

        this.pendingPlayCard = card;
        if (card.color === 'wild') {
            this.colorWheelModal.classList.add('show');
            return;
        }

        this.sfx.playCard();
        this.ws.send(JSON.stringify({
            action: 'play_card',
            card_id: card.id,
            chosen_color: card.color
        }));
    }

    finishWildPlay(color) {
        this.colorWheelModal.classList.remove('show');
        if (!this.pendingPlayCard) return;

        this.sfx.playCard();
        this.ws.send(JSON.stringify({
            action: 'play_card',
            card_id: this.pendingPlayCard.id,
            chosen_color: color
        }));
        this.pendingPlayCard = null;
    }

    createCardElement(card, isHand, isPlayable = false) {
        const div = document.createElement('div');
        div.className = `uno-card ${card.color}`;
        if (isHand) {
            if (isPlayable) div.classList.add('playable');
            else div.classList.add('unplayable');
        }

        const sym = this.getCardSymbolMarkup(card);
        div.innerHTML = `
            <div class="card-corner-label corner-tl">${sym}</div>
            <div class="card-center-oval">
                <div class="card-center-symbol">${sym}</div>
            </div>
            <div class="card-corner-label corner-br">${sym}</div>
        `;
        return div;
    }

    getCardSymbolMarkup(card) {
        if (card.value === 'skip') return '<i class="fa-solid fa-ban"></i>';
        if (card.value === 'reverse') return '<i class="fa-solid fa-arrows-rotate"></i>';
        if (card.value === 'draw2') return '+2';
        if (card.value === 'draw4') return '+4';
        if (card.value === 'wild') return '<i class="fa-solid fa-wand-magic-sparkles"></i>';
        return card.value;
    }
}

function jsonParse(str) {
    try {
        return JSON.parse(str);
    } catch (e) {
        return null;
    }
}

window.addEventListener('DOMContentLoaded', () => {
    window.app = new UnoMultiplayerApp();
});
