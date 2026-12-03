"""
UNO! Multiplayer Game Server (Cloud & Local Ready)
- Phục vụ Web UI (HTML, CSS, JS) và WebSocket trên CÙNG 1 CỔNG (Single Port).
- Tương thích 100% với các nền tảng Cloud: Render, Railway, Koyeb, Heroku, v.v.
- Hỗ trợ Voice Mic (WebRTC Signaling) và Live Room Chat giữa 4 người chơi khác mạng Internet.
"""

import os
import json
import random
from aiohttp import web

PORT = int(os.environ.get('PORT', 8080))
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
COLORS = ['red', 'blue', 'green', 'yellow']

def create_uno_deck():
    deck = []
    card_id = 1
    for color in COLORS:
        deck.append({'id': card_id, 'color': color, 'value': '0', 'type': 'number'})
        card_id += 1
        for val in range(1, 10):
            deck.append({'id': card_id, 'color': color, 'value': str(val), 'type': 'number'})
            card_id += 1
            deck.append({'id': card_id, 'color': color, 'value': str(val), 'type': 'number'})
            card_id += 1
        for act in ['skip', 'reverse', 'draw2']:
            deck.append({'id': card_id, 'color': color, 'value': act, 'type': 'action'})
            card_id += 1
            deck.append({'id': card_id, 'color': color, 'value': act, 'type': 'action'})
            card_id += 1

    for _ in range(4):
        deck.append({'id': card_id, 'color': 'wild', 'value': 'wild', 'type': 'wild'})
        card_id += 1
        deck.append({'id': card_id, 'color': 'wild', 'value': 'draw4', 'type': 'wild'})
        card_id += 1

    random.shuffle(deck)
    return deck

class GameRoom:
    def __init__(self, room_code):
        self.room_code = room_code
        self.players = []
        self.deck = []
        self.discard_pile = []
        self.current_turn = 0
        self.direction = 1
        self.active_color = 'red'
        self.has_drawn_this_turn = False
        self.game_started = False
        self.winner = None

    def add_player(self, ws, name, avatar, player_id):
        if len(self.players) >= 4:
            return False
        is_waiting = self.game_started
        self.players.append({
            'ws': ws,
            'id': player_id,
            'name': name or f"Người chơi {len(self.players) + 1}",
            'avatar': avatar or f"seed{len(self.players) + 1}",
            'hand': [],
            'called_uno': False,
            'mic_on': False,
            'waiting_next_round': is_waiting
        })
        return True

    def active_indices(self):
        return [i for i, p in enumerate(self.players) if not p.get('waiting_next_round')]

    def get_next_active_index(self, steps=1):
        active = self.active_indices()
        if not active:
            return 0
        if self.current_turn in active:
            pos = active.index(self.current_turn)
            new_pos = (pos + self.direction * steps) % len(active)
            return active[new_pos]
        return active[0]

    def advance_turn(self, steps=1):
        self.current_turn = self.get_next_active_index(steps)

    def remove_player(self, ws):
        removed_idx = next((i for i, p in enumerate(self.players) if p['ws'] == ws), None)
        if removed_idx is None:
            return len(self.players) == 0

        was_active = not self.players[removed_idx].get('waiting_next_round')
        self.players.pop(removed_idx)
        if len(self.players) == 0:
            return True

        if self.game_started and not self.winner:
            if removed_idx < self.current_turn:
                self.current_turn -= 1
            active = self.active_indices()
            if len(active) == 1:
                # Chỉ còn 1 người đang chơi -> kết thúc ván để mọi người (kể cả người chờ) bắt đầu ván mới
                self.winner = self.players[active[0]]['name']
            elif len(active) == 0:
                self.game_started = False
            elif was_active and self.current_turn not in active:
                # Chuyển sang người active kế tiếp hợp lệ
                next_candidates = [i for i in active if i >= self.current_turn]
                self.current_turn = next_candidates[0] if next_candidates else active[0]
        return False

    def start_game(self):
        if len(self.players) < 2:
            return False
        self.game_started = True
        self.deck = create_uno_deck()
        self.discard_pile = []
        self.current_turn = 0
        self.direction = 1
        self.has_drawn_this_turn = False
        self.winner = None

        for p in self.players:
            p['waiting_next_round'] = False
            p['hand'] = [self.draw_card() for _ in range(7)]
            p['called_uno'] = False

        first_card = self.draw_card()
        while first_card['color'] == 'wild' or first_card['type'] == 'action':
            self.deck.insert(0, first_card)
            first_card = self.draw_card()

        self.discard_pile.append(first_card)
        self.active_color = first_card['color']
        return True

    def draw_card(self):
        if not self.deck:
            if len(self.discard_pile) <= 1:
                return None
            top = self.discard_pile.pop()
            self.deck = self.discard_pile[:]
            self.discard_pile = [top]
            random.shuffle(self.deck)
        return self.deck.pop() if self.deck else None

    def is_card_playable(self, card):
        if not self.discard_pile:
            return True
        top = self.discard_pile[-1]
        if card['color'] == 'wild':
            return True
        if card['color'] == self.active_color:
            return True
        if card['value'] == top['value']:
            return True
        return False

    def get_state_for_player(self, player_idx):
        players_data = []
        for i, p in enumerate(self.players):
            players_data.append({
                'idx': i,
                'id': p['id'],
                'name': p['name'],
                'avatar': p['avatar'],
                'card_count': len(p['hand']),
                'called_uno': p['called_uno'],
                'mic_on': p.get('mic_on', False),
                'waiting_next_round': p.get('waiting_next_round', False),
                'hand': p['hand'] if i == player_idx else None
            })

        am_i_waiting = (
            self.players[player_idx].get('waiting_next_round', False)
            if player_idx < len(self.players)
            else False
        )

        return {
            'type': 'game_state',
            'room_code': self.room_code,
            'my_index': player_idx,
            'my_id': self.players[player_idx]['id'] if player_idx < len(self.players) else None,
            'am_i_waiting': am_i_waiting,
            'game_started': self.game_started,
            'players': players_data,
            'current_turn': self.current_turn,
            'direction': self.direction,
            'active_color': self.active_color,
            'deck_count': len(self.deck),
            'top_card': self.discard_pile[-1] if self.discard_pile else None,
            'has_drawn': self.has_drawn_this_turn,
            'winner': self.winner
        }

rooms = {}

async def broadcast_room(room, message_dict=None, exclude_ws=None):
    for i, p in enumerate(room.players):
        if exclude_ws and p['ws'] == exclude_ws:
            continue
        try:
            if message_dict:
                payload = json.dumps(message_dict)
            else:
                payload = json.dumps(room.get_state_for_player(i))
            await p['ws'].send_str(payload)
        except Exception:
            pass

async def websocket_handler(request):
    ws = web.WebSocketResponse(heartbeat=25)
    await ws.prepare(request)

    current_room = None
    player_id = str(random.randint(100000, 999999))

    try:
        async for msg in ws:
            if msg.type == web.WSMsgType.TEXT:
                data = json.loads(msg.data)
                action = data.get('action')

                if action == 'create_room':
                    room_code = str(random.randint(1000, 9999))
                    current_room = GameRoom(room_code)
                    rooms[room_code] = current_room
                    current_room.add_player(ws, data.get('name'), data.get('avatar'), player_id)
                    await broadcast_room(current_room)

                elif action == 'join_room':
                    code = str(data.get('room_code', '')).strip()
                    if code in rooms:
                        room = rooms[code]
                        if len(room.players) >= 4:
                            await ws.send_str(json.dumps({'type': 'error', 'msg': 'Phòng đã đủ 4 người chơi!'}))
                        else:
                            current_room = room
                            was_started = room.game_started
                            current_room.add_player(ws, data.get('name'), data.get('avatar'), player_id)
                            await broadcast_room(current_room)
                            if was_started:
                                joined_name = data.get('name') or f"Người chơi {len(room.players)}"
                                await broadcast_room(current_room, {
                                    'type': 'banner',
                                    'msg': f"👋 {joined_name} đã vào phòng (chờ ván sau để chơi)!"
                                })
                    else:
                        await ws.send_str(json.dumps({'type': 'error', 'msg': 'Mã phòng không tồn tại!'}))

                elif action == 'start_game':
                    if current_room and not current_room.game_started:
                        if current_room.players and current_room.players[0]['ws'] == ws:
                            if len(current_room.players) >= 2:
                                current_room.start_game()
                                await broadcast_room(current_room)
                            else:
                                await ws.send_str(json.dumps({'type': 'error', 'msg': 'Cần ít nhất 2 người để bắt đầu!'}))

                elif action == 'restart_game':
                    if current_room and current_room.players and current_room.players[0]['ws'] == ws:
                        if len(current_room.players) >= 2:
                            current_room.start_game()
                            await broadcast_room(current_room)
                        else:
                            await ws.send_str(json.dumps({'type': 'error', 'msg': 'Cần ít nhất 2 người để chơi ván mới!'}))

                elif action == 'play_card':
                    if current_room and current_room.game_started and not current_room.winner:
                        p_idx = next((i for i, p in enumerate(current_room.players) if p['ws'] == ws), None)
                        if p_idx == current_room.current_turn:
                            card_id = data.get('card_id')
                            chosen_color = data.get('chosen_color')
                            player = current_room.players[p_idx]
                            card = next((c for c in player['hand'] if c['id'] == card_id), None)

                            if card and current_room.is_card_playable(card):
                                player['hand'].remove(card)
                                current_room.discard_pile.append(card)
                                current_room.active_color = chosen_color if card['color'] == 'wild' else card['color']
                                current_room.has_drawn_this_turn = False

                                if len(player['hand']) == 1 and not player['called_uno']:
                                    for _ in range(2):
                                        c_draw = current_room.draw_card()
                                        if c_draw:
                                            player['hand'].append(c_draw)
                                    await broadcast_room(current_room, {
                                        'type': 'banner',
                                        'msg': f"{player['name']} còn 1 lá nhưng quên hô UNO! Bị phạt rút 2 lá."
                                    })

                                if len(player['hand']) == 0:
                                    current_room.winner = player['name']
                                    await broadcast_room(current_room)
                                    continue

                                step = 1
                                if card['value'] == 'reverse':
                                    current_room.direction *= -1
                                elif card['value'] == 'skip':
                                    step = 2
                                elif card['value'] == 'draw2':
                                    step = 2
                                    nxt = current_room.get_next_active_index(1)
                                    for _ in range(2):
                                        c_draw = current_room.draw_card()
                                        if c_draw:
                                            current_room.players[nxt]['hand'].append(c_draw)
                                    current_room.players[nxt]['called_uno'] = False
                                elif card['value'] == 'draw4':
                                    step = 2
                                    nxt = current_room.get_next_active_index(1)
                                    for _ in range(4):
                                        c_draw = current_room.draw_card()
                                        if c_draw:
                                            current_room.players[nxt]['hand'].append(c_draw)
                                    current_room.players[nxt]['called_uno'] = False

                                current_room.advance_turn(step)
                                await broadcast_room(current_room)

                elif action == 'draw_card':
                    if current_room and current_room.game_started and not current_room.winner:
                        p_idx = next((i for i, p in enumerate(current_room.players) if p['ws'] == ws), None)
                        if p_idx == current_room.current_turn and not current_room.has_drawn_this_turn:
                            c_draw = current_room.draw_card()
                            if c_draw:
                                current_room.players[p_idx]['hand'].append(c_draw)
                                current_room.has_drawn_this_turn = True
                                current_room.players[p_idx]['called_uno'] = False
                                await broadcast_room(current_room)

                elif action == 'pass_turn':
                    if current_room and current_room.game_started and not current_room.winner:
                        p_idx = next((i for i, p in enumerate(current_room.players) if p['ws'] == ws), None)
                        if p_idx == current_room.current_turn and current_room.has_drawn_this_turn:
                            current_room.advance_turn(1)
                            current_room.has_drawn_this_turn = False
                            await broadcast_room(current_room)

                elif action == 'call_uno':
                    if current_room and current_room.game_started:
                        p_idx = next((i for i, p in enumerate(current_room.players) if p['ws'] == ws), None)
                        if p_idx is not None:
                            p = current_room.players[p_idx]
                            if not p.get('waiting_next_round') and len(p['hand']) <= 2 and not p['called_uno']:
                                p['called_uno'] = True
                                await broadcast_room(current_room, {'type': 'uno_shout', 'name': p['name']})
                                await broadcast_room(current_room)

                elif action == 'catch_uno':
                    target_idx = data.get('target_idx')
                    if current_room and current_room.game_started and target_idx is not None:
                        if 0 <= target_idx < len(current_room.players):
                            target = current_room.players[target_idx]
                            if len(target['hand']) == 1 and not target['called_uno']:
                                for _ in range(2):
                                    c_draw = current_room.draw_card()
                                    if c_draw:
                                        target['hand'].append(c_draw)
                                await broadcast_room(current_room, {
                                    'type': 'banner',
                                    'msg': f"🎯 Bắt được! {target['name']} quên hô UNO và bị phạt rút 2 lá!"
                                })
                                await broadcast_room(current_room)

                elif action == 'chat_message':
                    if current_room:
                        msg_text = str(data.get('text', '')).strip()
                        if msg_text:
                            p = next((p for p in current_room.players if p['ws'] == ws), None)
                            sender_name = p['name'] if p else "Ẩn danh"
                            await broadcast_room(current_room, {
                                'type': 'chat',
                                'sender_id': player_id,
                                'sender': sender_name,
                                'text': msg_text
                            })

                elif action == 'toggle_mic':
                    if current_room:
                        p = next((p for p in current_room.players if p['ws'] == ws), None)
                        if p:
                            p['mic_on'] = bool(data.get('mic_on'))
                            await broadcast_room(current_room)

                elif action == 'webrtc_signal':
                    if current_room:
                        target_id = data.get('target_id')
                        signal_data = data.get('signal')
                        target_player = next((p for p in current_room.players if p['id'] == target_id), None)
                        if target_player:
                            await target_player['ws'].send_str(json.dumps({
                                'type': 'webrtc_signal',
                                'from_id': player_id,
                                'signal': signal_data
                            }))

    finally:
        if current_room:
            await broadcast_room(current_room, {
                'type': 'webrtc_peer_left',
                'peer_id': player_id
            }, exclude_ws=ws)

            is_empty = current_room.remove_player(ws)
            if is_empty:
                if current_room.room_code in rooms:
                    del rooms[current_room.room_code]
            else:
                if current_room.current_turn >= len(current_room.players):
                    current_room.current_turn = 0
                await broadcast_room(current_room)

    return ws

async def index_handler(request):
    return web.FileResponse(os.path.join(BASE_DIR, 'index.html'))

def init_app():
    app = web.Application()
    app.router.add_get('/ws', websocket_handler)
    app.router.add_get('/', index_handler)
    # Serve static files (css, js, html)
    app.router.add_static('/', path=BASE_DIR, name='static')
    return app

if __name__ == '__main__':
    app = init_app()
    print("=" * 60)
    print(" UNO! ONLINE MULTIPLAYER SERVER (CLOUD DEPLOY READY)")
    print(f" -> Đang chạy cổng: {PORT}")
    print("=" * 60)
    web.run_app(app, host='0.0.0.0', port=PORT)
