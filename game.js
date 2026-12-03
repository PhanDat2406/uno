/**
 * UNO!™ Multiplayer Client
 * - WebRTC Audio Mesh (Perfect Negotiation) cho Loa & Mic chuẩn 2 chiều giữa 4 người chơi.
 * - VAD (Voice Activity Detection) phát hiện người đang nói để hiển thị sóng âm quanh avatar.
 * - Room Text Chat + Bong bóng đoạn chat mới nhất hiển thị ngay trên đầu người chơi.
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
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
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
        this.isSpeakerOn = true;
        this.peerConnections = {}; // target_id -> { id, pc, polite, makingOffer, ignoreOffer, isSettingRemoteAnswerPending, iceQueue, audioSender }
        this.vadCtx = null;
        this.vadTrackers = {}; // peer_id -> { interval, source, analyser }
        this.speakingPeers = {}; // peer_id -> boolean
        this.chatBubbleTimers = {}; // slotIdx -> timeoutId
        this.lastWinnerShown = null;

        this.rtcConfig = {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
                { urls: 'stun:stun2.l.google.com:19302' },
                { urls: 'stun:stun3.l.google.com:19302' },
                { urls: 'stun:stun.cloudflare.com:3478' }
            ],
            iceCandidatePoolSize: 4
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
        this.spectatorWaitBox = document.getElementById('spectator-wait-box');

        // Modals
        this.colorWheelModal = document.getElementById('color-wheel-modal');
        this.gameoverModal = document.getElementById('gameover-modal');
        this.btnRematch = document.getElementById('btn-rematch');
        this.btnBackLobby = document.getElementById('btn-back-lobby');
        this.rulesModal = document.getElementById('rules-modal');
        this.btnQuickRules = document.getElementById('btn-quick-rules');
        this.btnCloseRules = document.getElementById('btn-close-rules');
        this.btnSoundToggle = document.getElementById('btn-sound-toggle');
        this.btnLeaveRoom = document.getElementById('btn-leave-room');

        // Voice & Chat UI
        this.btnMicToggle = document.getElementById('btn-mic-toggle');
        this.btnSpeakerToggle = document.getElementById('btn-speaker-toggle');
        this.audioUnlockBanner = document.getElementById('audio-unlock-banner');
        this.btnToggleChat = document.getElementById('btn-toggle-chat');
        this.chatBadgeDot = document.getElementById('chat-badge-dot');
        this.chatFloatingPanel = document.getElementById('chat-floating-panel');
        this.btnCloseChat = document.getElementById('btn-close-chat');
        this.chatMessagesBox = document.getElementById('chat-messages-box');
        this.inputChatText = document.getElementById('input-chat-text');
        this.btnSendChat = document.getElementById('btn-send-chat');
        this.audioStreamsContainer = document.getElementById('audio-streams-container');
        this.topbarCommLeft = document.getElementById('topbar-comm-left');
        this.topbarCommRight = document.getElementById('topbar-comm-right');
        this.humanCommDock = document.getElementById('human-comm-dock');

        this.syncCommButtonsPlacement();
        window.addEventListener('resize', () => this.syncCommButtonsPlacement());

        // Bind events
        this.btnCreateRoom.addEventListener('click', () => {
            this.unlockAudioOutput();
            this.createRoom();
        });
        this.btnJoinRoom.addEventListener('click', () => {
            this.unlockAudioOutput();
            this.joinRoom();
        });
        this.btnHostStart.addEventListener('click', () => {
            this.unlockAudioOutput();
            this.startGame();
        });
        this.btnDraw.addEventListener('click', () => this.sendDraw());
        this.drawDeck.addEventListener('click', () => this.sendDraw());
        this.btnPass.addEventListener('click', () => this.sendPass());
        this.btnShoutUno.addEventListener('click', () => this.sendUnoShout());
        this.btnRematch.addEventListener('click', () => this.restartGame());
        this.btnBackLobby.addEventListener('click', () => location.reload());
        this.btnLeaveRoom.addEventListener('click', () => location.reload());

        this.btnQuickRules.addEventListener('click', () => this.rulesModal.classList.add('show'));
        this.btnCloseRules.addEventListener('click', () => this.rulesModal.classList.remove('show'));
        this.btnSoundToggle.addEventListener('click', () => {
            this.sfx.enabled = !this.sfx.enabled;
            this.btnSoundToggle.innerHTML = this.sfx.enabled
                ? '<i class="fa-solid fa-volume-high"></i>'
                : '<i class="fa-solid fa-volume-xmark"></i>';
        });

        // Bật/tắt Mic & Loa
        this.btnMicToggle.addEventListener('click', () => this.toggleMicrophone());
        this.btnSpeakerToggle.addEventListener('click', () => this.toggleSpeaker());
        this.audioUnlockBanner.addEventListener('click', () => this.unlockAudioOutput());

        // Mở/đóng Chat
        this.btnToggleChat.addEventListener('click', () => {
            this.chatFloatingPanel.classList.toggle('open');
            this.chatBadgeDot.style.display = 'none';
            if (this.chatFloatingPanel.classList.contains('open')) {
                setTimeout(() => this.inputChatText.focus(), 50);
            }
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

    syncCommButtonsPlacement() {
        const isMobile = window.innerWidth <= 820;
        if (isMobile) {
            if (this.humanCommDock && this.btnMicToggle.parentElement !== this.humanCommDock) {
                this.humanCommDock.appendChild(this.btnMicToggle);
                this.humanCommDock.appendChild(this.btnSpeakerToggle);
                this.humanCommDock.appendChild(this.btnToggleChat);
            }
        } else {
            if (this.topbarCommLeft && this.btnMicToggle.parentElement !== this.topbarCommLeft) {
                this.topbarCommLeft.appendChild(this.btnMicToggle);
                this.topbarCommLeft.appendChild(this.btnSpeakerToggle);
            }
            if (this.topbarCommRight && this.btnToggleChat.parentElement !== this.topbarCommRight) {
                this.topbarCommRight.appendChild(this.btnToggleChat);
            }
        }
    }

    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        let wsUrl;
        if (window.location.port === '8080' || !window.location.port) {
            wsUrl = `${protocol}//${window.location.host}/ws`;
        } else {
            wsUrl = `${protocol}//${window.location.hostname}:8080/ws`;
        }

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
                this.appendChatMessage(data.sender_id, data.sender, data.text);
                this.showPlayerChatBubble(data.sender_id, data.sender, data.text);
            } else if (data.type === 'webrtc_signal') {
                this.handleWebRTCSignal(data.from_id, data.signal);
            } else if (data.type === 'webrtc_peer_left') {
                this.removePeerConnection(data.peer_id);
            } else if (data.type === 'error') {
                alert(data.msg);
            }
        };

        this.ws.onclose = () => {
            this.triggerBanner("⚠️ Mất kết nối tới máy chủ, đang thử kết nối lại...");
        };
    }

    // ================= Audio Output & Speaker Unlock =================
    ensureVadContext() {
        if (!this.vadCtx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) this.vadCtx = new AudioCtx();
        }
        if (this.vadCtx && this.vadCtx.state === 'suspended') {
            this.vadCtx.resume().catch(() => {});
        }
        return this.vadCtx;
    }

    unlockAudioOutput() {
        this.sfx.init();
        this.ensureVadContext();

        const audios = this.audioStreamsContainer.querySelectorAll('audio');
        let anyBlocked = false;
        const playPromises = [];

        audios.forEach(audioEl => {
            audioEl.muted = !this.isSpeakerOn;
            audioEl.volume = 1.0;
            if (this.isSpeakerOn && audioEl.srcObject) {
                const p = audioEl.play();
                if (p && p.catch) {
                    playPromises.push(p.catch(() => {
                        anyBlocked = true;
                    }));
                }
            }
        });

        Promise.all(playPromises).then(() => {
            this.audioUnlockBanner.style.display = anyBlocked ? 'block' : 'none';
        });
    }

    toggleSpeaker() {
        this.isSpeakerOn = !this.isSpeakerOn;
        if (this.isSpeakerOn) {
            this.btnSpeakerToggle.classList.add('active-speaker');
            this.btnSpeakerToggle.classList.remove('muted-speaker');
            this.btnSpeakerToggle.innerHTML = '<i class="fa-solid fa-headphones"></i>';
            this.btnSpeakerToggle.title = 'Loa đang bật (Nhấn để tắt)';
            this.triggerBanner("🔊 Đã bật Loa nghe bạn bè!");
            this.unlockAudioOutput();
        } else {
            this.btnSpeakerToggle.classList.remove('active-speaker');
            this.btnSpeakerToggle.classList.add('muted-speaker');
            this.btnSpeakerToggle.innerHTML = '<i class="fa-solid fa-volume-xmark"></i>';
            this.btnSpeakerToggle.title = 'Loa đang tắt (Nhấn để bật)';
            this.triggerBanner("🔇 Đã tắt Loa (không nghe tiếng người khác).");
            this.audioStreamsContainer.querySelectorAll('audio').forEach(a => {
                a.muted = true;
            });
            this.audioUnlockBanner.style.display = 'none';
        }
    }

    // ================= WebRTC Voice Chat (Perfect Negotiation) =================
    async toggleMicrophone() {
        this.unlockAudioOutput();

        if (!this.isMicOn) {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                alert("Trình duyệt không hỗ trợ mở Micro trên kết nối không an toàn! Vui lòng mở game qua link HTTPS (ngrok) hoặc localhost.");
                return;
            }
            try {
                this.localStream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true,
                        channelCount: 1,
                        sampleRate: 48000
                    },
                    video: false
                });

                this.isMicOn = true;
                this.btnMicToggle.classList.add('active-mic');
                this.btnMicToggle.innerHTML = '<i class="fa-solid fa-microphone"></i>';
                this.triggerBanner("🎙️ Micro đã bật! Mọi người có thể nghe rõ giọng bạn.");

                // Giám sát giọng nói của chính mình để hiện vòng sóng xanh quanh avatar
                this.setupVoiceActivity(this.myId, this.localStream);

                // Cập nhật trạng thái mic lên server
                if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                    this.ws.send(JSON.stringify({ action: 'toggle_mic', mic_on: true }));
                }

                // Gắn audioTrack vào toàn bộ peer connection
                const audioTrack = this.localStream.getAudioTracks()[0];
                if (audioTrack) {
                    for (const targetId of Object.keys(this.peerConnections)) {
                        const peer = this.peerConnections[targetId];
                        if (peer.audioSender) {
                            await peer.audioSender.replaceTrack(audioTrack);
                        } else {
                            peer.audioSender = peer.pc.addTrack(audioTrack, this.localStream);
                        }
                    }
                }
            } catch (err) {
                console.error("Lỗi cấp quyền microphone:", err);
                alert("Không thể mở Micro! Vui lòng cấp quyền Microphone trong trình duyệt (biểu tượng ổ khóa trên thanh địa chỉ).");
            }
        } else {
            this.isMicOn = false;
            this.stopVoiceActivity(this.myId);
            this.btnMicToggle.classList.remove('active-mic');
            this.btnMicToggle.innerHTML = '<i class="fa-solid fa-microphone-slash"></i>';
            this.triggerBanner("🔇 Micro đã tắt.");

            // Ngừng truyền track trên các peer nhưng giữ nguyên đường kết nối
            for (const targetId of Object.keys(this.peerConnections)) {
                const peer = this.peerConnections[targetId];
                if (peer.audioSender) {
                    await peer.audioSender.replaceTrack(null).catch(() => {});
                }
            }

            if (this.localStream) {
                this.localStream.getTracks().forEach(track => track.stop());
                this.localStream = null;
            }

            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({ action: 'toggle_mic', mic_on: false }));
            }
        }
    }

    syncVoicePeers(players) {
        if (!this.myId || !players) return;

        const activeIds = new Set();
        players.forEach(p => {
            if (p.id && p.id !== this.myId) {
                activeIds.add(p.id);
                if (!this.peerConnections[p.id]) {
                    this.createPeerConnection(p.id);
                }
            }
        });

        // Dọn dẹp peer đã thoát
        Object.keys(this.peerConnections).forEach(peerId => {
            if (!activeIds.has(peerId)) {
                this.removePeerConnection(peerId);
            }
        });
    }

    createPeerConnection(targetId) {
        if (this.peerConnections[targetId]) return this.peerConnections[targetId];

        const pc = new RTCPeerConnection(this.rtcConfig);
        const polite = String(this.myId) < String(targetId);

        const peer = {
            id: targetId,
            pc,
            polite,
            makingOffer: false,
            pendingNegotiation: false,
            ignoreOffer: false,
            isSettingRemoteAnswerPending: false,
            iceQueue: [],
            audioSender: null
        };
        this.peerConnections[targetId] = peer;

        // Nếu mic đang bật sẵn khi tạo peer mới -> thêm track ngay để tự động gửi Offer
        if (this.isMicOn && this.localStream) {
            const audioTrack = this.localStream.getAudioTracks()[0];
            if (audioTrack) {
                peer.audioSender = pc.addTrack(audioTrack, this.localStream);
            }
        }

        // Perfect Negotiation: onnegotiationneeded + pending retry khi signalingState chưa stable
        pc.onnegotiationneeded = () => this.negotiatePeer(peer);

        pc.onsignalingstatechange = () => {
            if (pc.signalingState === 'stable' && peer.pendingNegotiation) {
                this.negotiatePeer(peer);
            }
        };

        // Nhận stream âm thanh từ đối thủ và phát ra Loa chuẩn
        pc.ontrack = (event) => {
            const stream = (event.streams && event.streams[0])
                ? event.streams[0]
                : new MediaStream([event.track]);

            let audioEl = document.getElementById(`audio-peer-${targetId}`);
            if (!audioEl) {
                audioEl = document.createElement('audio');
                audioEl.id = `audio-peer-${targetId}`;
                audioEl.autoplay = true;
                audioEl.playsInline = true;
                this.audioStreamsContainer.appendChild(audioEl);
            }

            audioEl.srcObject = stream;
            audioEl.muted = !this.isSpeakerOn;
            audioEl.volume = 1.0;

            if (this.isSpeakerOn) {
                const playPromise = audioEl.play();
                if (playPromise && playPromise.catch) {
                    playPromise.catch(() => {
                        this.audioUnlockBanner.style.display = 'block';
                    });
                }
            }

            // Gắn bộ nhận diện giọng nói cho người bạn này
            this.setupVoiceActivity(targetId, stream);
        };

        // Gửi ICE Candidate
        pc.onicecandidate = ({ candidate }) => {
            if (candidate && this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({
                    action: 'webrtc_signal',
                    target_id: targetId,
                    signal: { candidate }
                }));
            }
        };

        // Tự động phục hồi nếu kết nối WebRTC bị rớt
        pc.oniceconnectionstatechange = () => {
            if (pc.iceConnectionState === 'failed') {
                pc.restartIce();
            }
        };

        return peer;
    }

    async negotiatePeer(peer) {
        const pc = peer.pc;
        if (peer.makingOffer) return;
        if (pc.signalingState !== 'stable') {
            peer.pendingNegotiation = true;
            return;
        }
        try {
            peer.makingOffer = true;
            peer.pendingNegotiation = false;
            const offer = await pc.createOffer();
            if (pc.signalingState !== 'stable') {
                peer.pendingNegotiation = true;
                return;
            }
            await pc.setLocalDescription(offer);
            if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({
                    action: 'webrtc_signal',
                    target_id: peer.id,
                    signal: { description: pc.localDescription }
                }));
            }
        } catch (err) {
            console.error("Negotiation error:", err);
        } finally {
            peer.makingOffer = false;
        }
    }

    async handleWebRTCSignal(fromId, signal) {
        let peer = this.peerConnections[fromId];
        if (!peer) {
            peer = this.createPeerConnection(fromId);
        }
        const pc = peer.pc;

        try {
            const description = signal.description || signal.sdp;
            if (description) {
                const readyForOffer =
                    !peer.makingOffer &&
                    (pc.signalingState === 'stable' || peer.isSettingRemoteAnswerPending);
                const offerCollision = description.type === 'offer' && !readyForOffer;

                peer.ignoreOffer = !peer.polite && offerCollision;
                if (peer.ignoreOffer) return;

                peer.isSettingRemoteAnswerPending = description.type === 'answer';
                await pc.setRemoteDescription(new RTCSessionDescription(description));
                peer.isSettingRemoteAnswerPending = false;

                // Xử lý các ICE candidate đã đến trước đó
                while (peer.iceQueue.length > 0) {
                    const cand = peer.iceQueue.shift();
                    await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                }

                if (description.type === 'offer') {
                    // Đảm bảo nếu mình đang bật mic thì gắn track trước khi trả lời Answer
                    if (this.isMicOn && this.localStream && !peer.audioSender) {
                        const track = this.localStream.getAudioTracks()[0];
                        if (track) peer.audioSender = pc.addTrack(track, this.localStream);
                    }
                    const answer = await pc.createAnswer();
                    await pc.setLocalDescription(answer);
                    this.ws.send(JSON.stringify({
                        action: 'webrtc_signal',
                        target_id: fromId,
                        signal: { description: pc.localDescription }
                    }));
                }
            } else if (signal.candidate) {
                if (pc.remoteDescription && pc.remoteDescription.type) {
                    await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
                } else {
                    peer.iceQueue.push(signal.candidate);
                }
            }
        } catch (err) {
            if (!peer.ignoreOffer) {
                console.error("WebRTC signal error:", err);
            }
        }
    }

    removePeerConnection(peerId) {
        this.stopVoiceActivity(peerId);
        if (this.peerConnections[peerId]) {
            this.peerConnections[peerId].pc.close();
            delete this.peerConnections[peerId];
        }
        const audioEl = document.getElementById(`audio-peer-${peerId}`);
        if (audioEl) audioEl.remove();
    }

    // ================= Voice Activity Detection (Sóng âm khi nói) =================
    setupVoiceActivity(peerId, stream) {
        if (!peerId || !stream || stream.getAudioTracks().length === 0) return;
        this.stopVoiceActivity(peerId);

        const ctx = this.ensureVadContext();
        if (!ctx) return;

        try {
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            analyser.smoothingTimeConstant = 0.4;
            source.connect(analyser);

            const dataArray = new Uint8Array(analyser.frequencyBinCount);
            const interval = setInterval(() => {
                if (!this.gameState || !this.gameState.players) return;

                const playerObj = this.gameState.players.find(p => p.id === peerId);
                const isSelf = peerId === this.myId;
                const micActive = isSelf ? this.isMicOn : (playerObj && playerObj.mic_on);
                const speakerMuted = !isSelf && !this.isSpeakerOn;

                let isSpeaking = false;
                if (micActive && !speakerMuted) {
                    analyser.getByteFrequencyData(dataArray);
                    let sum = 0;
                    for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
                    const avg = sum / dataArray.length;
                    isSpeaking = avg > 10;
                }

                if (this.speakingPeers[peerId] !== isSpeaking) {
                    this.speakingPeers[peerId] = isSpeaking;
                    this.updateSpeakingIndicator(peerId, isSpeaking);
                }
            }, 100);

            this.vadTrackers[peerId] = { interval, source, analyser };
        } catch (e) {
            console.warn("VAD init skipped:", e);
        }
    }

    stopVoiceActivity(peerId) {
        if (this.vadTrackers[peerId]) {
            clearInterval(this.vadTrackers[peerId].interval);
            try {
                this.vadTrackers[peerId].source.disconnect();
            } catch (e) {}
            delete this.vadTrackers[peerId];
        }
        this.speakingPeers[peerId] = false;
        this.updateSpeakingIndicator(peerId, false);
    }

    updateSpeakingIndicator(peerId, isSpeaking) {
        if (!this.gameState || !this.gameState.players) return;
        const p = this.gameState.players.find(pl => pl.id === peerId);
        if (!p) return;

        const slotIdx = this.playerIndexToSlot(p.idx);
        if (slotIdx === null) return;
        const hud = document.querySelector(`#slot-${slotIdx} .player-hud`);
        if (hud) {
            hud.classList.toggle('is-speaking', isSpeaking);
        }
    }

    // ================= Text Chat & Bong bóng trên đầu người chơi =================
    sendChatMessage(customText = null) {
        const text = customText || this.inputChatText.value.trim();
        if (!text || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;

        this.ws.send(JSON.stringify({
            action: 'chat_message',
            text: text
        }));
        if (!customText) this.inputChatText.value = '';
    }

    appendChatMessage(senderId, sender, text) {
        const isMine = (senderId && senderId === this.myId) || sender === this.playerName;
        const msgDiv = document.createElement('div');
        msgDiv.className = `chat-msg ${isMine ? 'mine' : ''}`;

        const nameSpan = document.createElement('span');
        nameSpan.className = 'sender-name';
        nameSpan.textContent = `${sender}:`;

        const textNode = document.createTextNode(` ${text}`);
        msgDiv.appendChild(nameSpan);
        msgDiv.appendChild(textNode);

        this.chatMessagesBox.appendChild(msgDiv);
        this.chatMessagesBox.scrollTop = this.chatMessagesBox.scrollHeight;

        if (!this.chatFloatingPanel.classList.contains('open') && !isMine) {
            this.chatBadgeDot.style.display = 'block';
        }
    }

    showPlayerChatBubble(senderId, senderName, text) {
        if (!this.gameState || !this.gameState.players) return;

        let player = this.gameState.players.find(p => p.id === senderId);
        if (!player) {
            player = this.gameState.players.find(p => p.name === senderName);
        }
        if (!player) return;

        const slotIdx = this.playerIndexToSlot(player.idx);
        if (slotIdx === null) return;

        const bubbleEl = document.getElementById(`chat-bubble-${slotIdx}`);
        if (!bubbleEl) return;

        bubbleEl.textContent = text;
        bubbleEl.classList.remove('show');
        void bubbleEl.offsetWidth; // trigger reflow để chạy lại animation tin nhắn mới nhất
        bubbleEl.classList.add('show');

        if (this.chatBubbleTimers[slotIdx]) {
            clearTimeout(this.chatBubbleTimers[slotIdx]);
        }
        this.chatBubbleTimers[slotIdx] = setTimeout(() => {
            bubbleEl.classList.remove('show');
        }, 5000);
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

    restartGame() {
        this.ws.send(JSON.stringify({ action: 'restart_game' }));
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

        // Tự động đồng bộ kết nối Voice với mọi người trong phòng (kể cả từ lúc ở phòng chờ)
        this.syncVoicePeers(state.players);

        if (!state.game_started) {
            this.lobbyModal.classList.remove('show');
            this.waitingModal.classList.add('show');
            this.renderWaitingRoom();
            return;
        }

        this.lobbyModal.classList.remove('show');
        this.waitingModal.classList.remove('show');

        if (state.winner) {
            if (this.lastWinnerShown !== state.winner) {
                this.lastWinnerShown = state.winner;
                this.sfx.victory();
            }
            const title = document.getElementById('gameover-title');
            const desc = document.getElementById('gameover-desc');
            if (state.winner === this.playerName) {
                title.textContent = "🏆 BẠN ĐÃ CHIẾN THẮNG!";
                desc.textContent = "Xin chúc mừng, bạn đã đánh bại bạn bè của mình!";
            } else {
                title.textContent = `🎉 ${state.winner} ĐÃ CHIẾN THẮNG!`;
                desc.textContent = "Đối thủ đã hết bài trước. Hãy phục thù ở ván sau!";
            }
            this.btnRematch.style.display = this.myIndex === 0 ? 'inline-block' : 'none';
            this.gameoverModal.classList.add('show');
        } else {
            this.lastWinnerShown = null;
            this.gameoverModal.classList.remove('show');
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
                const micBadge = p.mic_on
                    ? '<span style="color:#10b981;font-size:11px;margin-left:4px;"><i class="fa-solid fa-microphone"></i></span>'
                    : '';
                card.innerHTML = `
                    <img src="https://api.dicebear.com/7.x/avataaars/svg?seed=${p.avatar}" alt="Avatar">
                    <div>
                        <div class="waiting-slot-name">${p.name} ${i === this.myIndex ? '(Bạn)' : ''} ${micBadge}</div>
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
        if (state.am_i_waiting) {
            this.humanHand.style.display = 'none';
            if (this.spectatorWaitBox) this.spectatorWaitBox.style.display = 'flex';
        } else {
            this.humanHand.style.display = 'flex';
            if (this.spectatorWaitBox) this.spectatorWaitBox.style.display = 'none';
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
        }

        if (this.isMyTurn() && !state.winner && !state.am_i_waiting) {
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

    playerIndexToSlot(pIdx) {
        if (!this.gameState || !this.gameState.players) return null;
        const total = this.gameState.players.length;
        if (pIdx === null || pIdx === undefined || total === 0) return null;
        return (pIdx - this.myIndex + total) % total;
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
        const hudEl = slotEl ? slotEl.querySelector('.player-hud') : null;

        if (!p) {
            if (nameEl) nameEl.textContent = 'Trống';
            if (countEl) countEl.textContent = '0';
            if (handEl && slotIdx !== 0) handEl.innerHTML = '';
            if (unoBubble) unoBubble.style.display = 'none';
            if (catchBtn) catchBtn.style.display = 'none';
            if (micStatus) micStatus.style.display = 'none';
            if (hudEl) hudEl.classList.remove('is-speaking');
            slotEl.classList.remove('active-turn');
            return;
        }

        if (nameEl) nameEl.textContent = slotIdx === 0 ? `${p.name} (Bạn)` : p.name;
        if (countEl) {
            countEl.textContent = p.waiting_next_round ? 'Chờ ván sau' : p.card_count;
        }
        if (avatarEl) avatarEl.src = `https://api.dicebear.com/7.x/avataaars/svg?seed=${p.avatar}`;

        const micActive = slotIdx === 0 ? this.isMicOn : p.mic_on;
        if (micStatus) {
            micStatus.style.display = 'flex';
            if (micActive) {
                micStatus.className = 'mic-status-tag active';
                micStatus.innerHTML = '<i class="fa-solid fa-microphone"></i>';
            } else {
                micStatus.className = 'mic-status-tag';
                micStatus.innerHTML = '<i class="fa-solid fa-microphone-slash"></i>';
            }
        }

        if (hudEl) {
            hudEl.classList.toggle('is-speaking', Boolean(micActive && this.speakingPeers[p.id]));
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
