// ==========================================
// 1. CONFIGURATION
// ==========================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, updateDoc, onSnapshot, arrayUnion  } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCsmBkKrYe7Xcoy9RLDWXZfM5UHRCewC3k",
  authDomain: "clue-bc881.firebaseapp.com",
  projectId: "clue-bc881",
  storageBucket: "clue-bc881.firebasestorage.app",
  messagingSenderId: "368258306759",
  appId: "1:368258306759:web:9fae48fa318ddfbe9a64e2"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth();
const db = getFirestore(app);

signInAnonymously(auth);

// ==========================================
// 2. GAME CONSTANTS & STATE
// ==========================================
const BOARD_SIZE = 5;

const SUSPECTS = ['Scarlet', 'Green', 'Mustard', 'White', 'Peacock', 'Plum'];
const WEAPONS = ['Knife', 'Rope', 'Gun', 'Wrench', 'Candlestick', 'Pipe'];

// All 9 Rooms
const ROOMS = [
    'Kitchen', 'Ballroom', 'Conservatory',
    'Dining', 'Billiard', 'Library',
    'Lounge', 'Hall', 'Study'
];

// 5x5 Grid Mapping (Room every 2nd tile)
const ROOM_COORDS = {
    '0,0': 'Kitchen',       '2,0': 'Ballroom',      '4,0': 'Conservatory',
    '0,2': 'Dining',        '2,2': 'Billiard',      '4,2': 'Library',
    '0,4': 'Lounge',        '2,4': 'Hall',          '4,4': 'Study'
};

let state = {
    roomCode: null,
    uid: null,
    name: "Guest",
    unsubscribe: null,
    gameData: null 
};

// ==========================================
// 3. UI REFERENCES
// ==========================================
const screens = {
    menu: document.getElementById('menu-screen'),
    lobby: document.getElementById('lobby-screen'),
    game: document.getElementById('game-screen')
};

// ==========================================
// 4. HELPER FUNCTIONS
// ==========================================
const showScreen = (screenName) => {
    Object.values(screens).forEach(el => el.classList.add('hidden'));
    screens[screenName].classList.remove('hidden');
};

const logMsg = (msg) => {
    const log = document.getElementById('game-log');
    log.innerHTML = `<div>${msg}</div>` + log.innerHTML;
};

// Initialize Dropdowns
const initDropdowns = () => {
    const fill = (id, arr) => {
        const el = document.getElementById(id);
        el.innerHTML = arr.map(i => `<option value="${i}">${i}</option>`).join('');
    };
    fill('sel-suspect', SUSPECTS);
    fill('sel-weapon', WEAPONS);
};
initDropdowns();

// ==========================================
// 5. CORE LOGIC
// ==========================================

// --- AUTH & SETUP ---
async function initApp() {
    const userCred = await signInAnonymously(auth);
    state.uid = userCred.user.uid;
    console.log("Signed in as", state.uid);
}
initApp();

// --- MENU ACTIONS ---
document.getElementById('btn-create-game').onclick = async () => {
    const name = document.getElementById('player-name-input').value || "Host";
    state.name = name;
    
    const code = Math.random().toString(36).substring(2, 6).toUpperCase();
    state.roomCode = code;

    const initialData = {
        status: 'lobby',
        hostId: state.uid,
        players: [{
            uid: state.uid,
            name: name,
            ready: false,
            x: 1, y: 1, // Start in Hallway intersection
            color: '#e74c3c'
        }],
        turnIndex: 0,
        diceRoll: 0,
        movesLeft: 0,
        winner: null,
        lastLog: "Room created.",
        solution: {} 
    };

    await setDoc(doc(db, "rooms", code), initialData);
    subscribeToRoom(code);
};

document.getElementById('btn-join-game').onclick = async () => {
    const name = document.getElementById('player-name-input').value || "Guest";
    const code = document.getElementById('room-code-input').value.toUpperCase();
    state.name = name;

    const roomRef = doc(db, "rooms", code);
    const snap = await getDoc(roomRef);

    if (snap.exists() && snap.data().status === 'lobby') {
        const players = snap.data().players;
        if (players.length >= 6) return alert("Room full");

        const newPlayer = {
            uid: state.uid,
            name: name,
            ready: false,
            x: 1, y: 1, // Start in Hallway intersection
            color: '#' + Math.floor(Math.random()*16777215).toString(16)
        };

        if (!players.find(p => p.uid === state.uid)) {
            await updateDoc(roomRef, {
                players: arrayUnion(newPlayer)
            });
        }
        state.roomCode = code;
        subscribeToRoom(code);
    } else {
        alert("Room not found or game started.");
    }
};

// --- REAL-TIME LISTENER ---
function subscribeToRoom(code) {
    const roomRef = doc(db, "rooms", code);
    
    state.unsubscribe = onSnapshot(roomRef, (docSnap) => {
        if (!docSnap.exists()) return;
        state.gameData = docSnap.data();
        
        if (state.gameData.status === 'lobby') {
            renderLobby();
        } else {
            renderGame();
        }
    });
}

// --- LOBBY LOGIC ---
function renderLobby() {
    showScreen('lobby');
    document.getElementById('lobby-room-code').innerText = state.roomCode;
    
    const list = document.getElementById('lobby-players');
    list.innerHTML = '';
    
    let allReady = true;
    state.gameData.players.forEach(p => {
        if (!p.ready) allReady = false;
        list.innerHTML += `
            <div class="player-item">
                <span>${p.name} ${p.uid === state.uid ? '(You)' : ''}</span>
                <span>${p.ready ? '✅ Ready' : '⏳ Waiting'}</span>
            </div>`;
    });

    const isHost = state.gameData.hostId === state.uid;
    const btnStart = document.getElementById('btn-start-game');
    
    if (isHost && state.gameData.players.length >= 2 && allReady) {
        btnStart.classList.remove('hidden');
    } else {
        btnStart.classList.add('hidden');
    }

    const myP = state.gameData.players.find(p => p.uid === state.uid);
    const btnReady = document.getElementById('btn-toggle-ready');
    if(myP && myP.ready) {
        btnReady.innerText = "Ready!";
        btnReady.classList.add('ready');
    } else {
        btnReady.innerText = "Click when Ready";
        btnReady.classList.remove('ready');
    }
}

document.getElementById('btn-toggle-ready').onclick = async () => {
    const players = [...state.gameData.players];
    const myIdx = players.findIndex(p => p.uid === state.uid);
    if (myIdx > -1) {
        players[myIdx].ready = !players[myIdx].ready;
        await updateDoc(doc(db, "rooms", state.roomCode), { players });
    }
};

document.getElementById('btn-start-game').onclick = async () => {
    const solution = {
        suspect: SUSPECTS[Math.floor(Math.random() * SUSPECTS.length)],
        weapon: WEAPONS[Math.floor(Math.random() * WEAPONS.length)],
        room: ROOMS[Math.floor(Math.random() * ROOMS.length)]
    };

    await updateDoc(doc(db, "rooms", state.roomCode), {
        status: 'playing',
        solution: solution,
        turnIndex: 0,
        lastLog: "Game Started! Mystery Set."
    });
};

// --- GAMEPLAY LOGIC ---
function renderGame() {
    showScreen('game');
    const data = state.gameData;
    const players = data.players;
    const currentPlayer = players[data.turnIndex];
    const isMyTurn = currentPlayer.uid === state.uid;
    const myPlayer = players.find(p => p.uid === state.uid);

    document.getElementById('turn-indicator').innerText = 
        isMyTurn ? "It's YOUR Turn!" : `Waiting for ${currentPlayer.name}...`;
    document.getElementById('moves-left').innerText = 
        `Moves: ${data.movesLeft || 0}`;

    if (data.winner) {
        alert(`${data.winner} solved the mystery! Game Over.`);
        window.location.reload();
        return;
    }

    // Render 5x5 Grid
    const boardEl = document.getElementById('game-board');
    boardEl.innerHTML = '';
    
    for (let y = 0; y < BOARD_SIZE; y++) {
        for (let x = 0; x < BOARD_SIZE; x++) {
            const tile = document.createElement('div');
            tile.classList.add('tile');
            
            const key = `${x},${y}`;
            const roomName = ROOM_COORDS[key];
            if (roomName) {
                // Add specific room class, e.g., 'room-kitchen'
                tile.classList.add(`room-${roomName.toLowerCase()}`);
                tile.innerText = roomName;
            }

            // Players
            players.forEach((p, idx) => {
                if (p.x === x && p.y === y) {
                    const token = document.createElement('div');
                    token.classList.add('player-token');
                    token.style.backgroundColor = p.color;
                    token.style.left = `${(idx * 5) + 5}px`; 
                    token.style.top = `${(idx * 3) + 5}px`;
                    token.title = p.name;
                    tile.appendChild(token);
                }
            });
            boardEl.appendChild(tile);
        }
    }

    // Controls Logic
    const btnRoll = document.getElementById('btn-roll');
    const moveControls = document.getElementById('move-controls');
    const guessControls = document.getElementById('guess-controls');
    const log = document.getElementById('game-log');

    if (log.lastChild?.innerText !== data.lastLog) {
        logMsg(data.lastLog);
    }

    btnRoll.classList.add('hidden');
    moveControls.classList.add('hidden');
    guessControls.classList.add('hidden');

    if (isMyTurn) {
        if (data.diceRoll === 0) {
            btnRoll.classList.remove('hidden');
        } else {
            const roomName = ROOM_COORDS[`${myPlayer.x},${myPlayer.y}`];
            
            if (data.movesLeft > 0) {
                moveControls.classList.remove('hidden');
            } else {
                if (roomName) {
                    guessControls.classList.remove('hidden');
                } else {
                    // Force End Turn if stuck in hallway
                    moveControls.classList.remove('hidden');
                }
            }
        }
    }
}

// --- ACTIONS ---

document.getElementById('btn-roll').onclick = async () => {
    const roll = Math.floor(Math.random() * 6) + 1;
    await updateDoc(doc(db, "rooms", state.roomCode), {
        diceRoll: roll,
        movesLeft: roll,
        lastLog: `${state.name} rolled a ${roll}`
    });
};

document.querySelectorAll('.move-btn[data-dir]').forEach(btn => {
    btn.onclick = async (e) => {
        const dir = e.target.dataset.dir;
        const players = [...state.gameData.players];
        const pIdx = state.gameData.turnIndex;
        let p = players[pIdx];

        let nx = p.x; 
        let ny = p.y;

        if (dir === 'up') ny--;
        if (dir === 'down') ny++;
        if (dir === 'left') nx--;
        if (dir === 'right') nx++;

        if (nx < 0 || ny < 0 || nx >= BOARD_SIZE || ny >= BOARD_SIZE) return;

        p.x = nx;
        p.y = ny;
        players[pIdx] = p;

        await updateDoc(doc(db, "rooms", state.roomCode), {
            players: players,
            movesLeft: state.gameData.movesLeft - 1
        });
    };
});

document.getElementById('btn-end-turn').onclick = async () => {
    const players = state.gameData.players;
    const p = players[state.gameData.turnIndex];
    const roomName = ROOM_COORDS[`${p.x},${p.y}`];

    if (roomName) {
        // Player clicked "End Turn/Stop" inside a room -> trigger guess
        await updateDoc(doc(db, "rooms", state.roomCode), { movesLeft: 0 });
    } else {
        nextTurn();
    }
};

document.getElementById('btn-submit-guess').onclick = async () => {
    const s = document.getElementById('sel-suspect').value;
    const w = document.getElementById('sel-weapon').value;
    const p = state.gameData.players[state.gameData.turnIndex];
    const r = ROOM_COORDS[`${p.x},${p.y}`];
    
    const sol = state.gameData.solution;
    
    if (s === sol.suspect && w === sol.weapon && r === sol.room) {
        await updateDoc(doc(db, "rooms", state.roomCode), {
            winner: state.name,
            lastLog: `WINNER! ${state.name} found: ${s}, ${w}, ${r}!`
        });
    } else {
        await updateDoc(doc(db, "rooms", state.roomCode), {
            lastLog: `${state.name} guessed wrong: ${s}, ${w}, ${r}`
        });
        nextTurn();
    }
};

document.getElementById('btn-skip-guess').onclick = () => {
    nextTurn();
};

async function nextTurn() {
    const nextIdx = (state.gameData.turnIndex + 1) % state.gameData.players.length;
    await updateDoc(doc(db, "rooms", state.roomCode), {
        turnIndex: nextIdx,
        diceRoll: 0,
        movesLeft: 0,
        lastLog: `Turn passed to ${state.gameData.players[nextIdx].name}`
    });
}