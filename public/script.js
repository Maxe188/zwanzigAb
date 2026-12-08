const socket = io({
    autoConnect: false
});

const nameDiv = document.getElementById('nameDiv');

const readyDiv = document.getElementById('readyDiv');
const playerList = document.getElementById('readyList');
const leaderbordTable = document.getElementById('leaderbordTable');
const usernameInput = document.getElementById('username');
const ownHandDiv = document.getElementById('myself');
const othersDiv = document.getElementById('others');
const centerDiv = document.getElementById('center');
const outButton = document.getElementById('outButton');
const leaveButton = document.getElementById('leaveButton');
const newGameBtn = document.getElementById('newGameBtn');
const joinGameBtn = document.getElementById('joinGameBtn');
const roomIDSpan = document.getElementById('roomIDSpan');
const roomIDIngameSpan = document.getElementById('roomIDIngameSpan');
const goText = document.createElement('h1');
goText.textContent = 'Los gehts!!!';

const gameDiv = document.getElementById('gameDiv');

var players = {}; // {id: {name: 'name', ?bot?: true/false}}
var username = "";
var lastGameState = {};

var choosingTrumpf = false;
var tradeing = false;
var playing = false;

var debugGame = false;

var selectedTradingCards = [];
var lastHand;
const rotations = {};

// handle IDs
const sessionID = sessionStorage.getItem("sessionID");
if (sessionID) socket.auth = { sessionID };
socket.connect();

socket.on("session", ({ sessionID }) => {
    // attach the session ID to the next reconnection attempts
    socket.auth = { sessionID };
    // store it in the sessionStorage
    sessionStorage.setItem("sessionID", sessionID); // future? may be changed to local storage to only be able to play one game
});

const lastBackground = localStorage.getItem("lastBackground");
if(lastBackground) changeBackground(lastBackground);

const lastUsername = localStorage.getItem("lastUsername");
if(lastUsername) usernameInput.value = lastUsername;
socket.on('name suggestion', (suggestedName) => {
    console.log('name suggestion: ' + suggestedName);
    if(usernameInput.value == "") {
        usernameInput.value = suggestedName;
        usernameInput.focus();
    }
});

document.getElementById('formName').addEventListener('submit', function (event) {
    event.preventDefault();
    username = usernameInput.value;
    // store last used username in browser
    localStorage.setItem("lastUsername", username);
    socket.emit('join room', { recivedName: username, roomInfo: 'any' });
    console.log('Dein Username ist: ' + username + '. Hallo ' + username + '!');
});
newGameBtn.onclick = () => {
    username = usernameInput.value;
    socket.emit('join room', { recivedName: username, roomInfo: 'create' });
    console.log('Dein Username ist: ' + username + '. Hallo ' + username + '!');
};
joinGameBtn.onclick = () => {
    username = usernameInput.value;
    const roomID = prompt('Raum ID eingeben:');
    socket.emit('join room', { recivedName: username, roomInfo: roomID });
    console.log('Dein Username ist: ' + username + '. Hallo ' + username + '!');
}
socket.on('joined room response', (response) => {
    if (response === 'nameTaken') {
        alert('Name schon vergeben!');
    } else if (response === 'roomFull') {
        alert('Raum ist voll!');
    } else if (response === 'gameRunning') {
        alert('Spiel läuft bereits!');
    } else if (response === 'roomNotFound') {
        alert('Raum nicht gefunden!');
    } else {
        nameDiv.style.display = 'none';
        readyDiv.style.display = 'block';
        console.log('joined room: ' + response); // future: show room name
    }
});

function addBot() {
    socket.emit('add bot');
    console.log('bot added');
}
function removeBot() {
    socket.emit('remove bot');
    console.log('bot removed');
}
// future: more join buttons

socket.on('update players', ({ backendPlayers, roomID }) => {
    console.log(backendPlayers);
    players = backendPlayers;
    playerList.innerHTML = "";
    for (const id in players) {
        const player = players[id];
        const item = document.createElement('li');
        item.textContent = player.name;
        playerList.appendChild(item);
    }
    roomIDSpan.textContent = roomID;
    roomIDIngameSpan.textContent = roomID;
});
document.getElementById('formStart').addEventListener('submit', function (event) {
    event.preventDefault();
    if (!(Object.keys(players).length >= 2)) { alert('Es müssen mindestens 2 Spieler da sein!'); return; }
    socket.emit('starting game');
});
document.getElementById('formDebugStart').addEventListener('submit', function (event) {
    event.preventDefault();
    socket.emit('starting debug game');
});

socket.on('start game', () => {
    console.log('game started');
    readyDiv.style.display = 'none';
    gameDiv.style.display = 'block';
    leaveButton.hidden = false;
});
socket.on('start debug game', () => {
    debugGame = true;
    console.log('debug game started');
    readyDiv.style.display = 'none';
    gameDiv.style.display = 'block';
    leaveButton.hidden = false;
});

// Menu buttons
leaveButton.onclick = () => {
    if (confirm('Spiel wirklich verlassen?\nEs wird für alle beendet!')) socket.emit('leave game');
};
document.getElementById('rules-button').onclick = () => {
    alert('Spielregeln:\n\n- Es wird mit 2-6 Spielern gespielt.\n- Jeder Spieler erhält 5 Karten.\n- Eine angespielt Farbe muss angebeben/bedient werden. Ansonsten muss Trumpf gespielt werden.\n- Ziel ist es, Stiche zu gewinnen und Punkte runter zu kommen.\n- Der erste Spieler mit 0 Punkten gewinnt.\n- Es wird mit einem doppelten deutschen Doppelkopfblatt gespielt:\n- Dabei gibt 4 Farben:\tEichel, Schipp, Herz, Schellen.\n- Und sechs Werte:\t\t7, Unter, Ober, König, 10, Ass.\n\nViel Spaß beim Spielen!');
}
document.getElementById('background-button').onclick = () => {
    document.getElementById('chooseBackground').style.display = 'flex';
    socket.emit('request backgrounds');
};
socket.on('backgrounds', (backgroundNames) => {
    //console.log('backgrounds received: ' + backgroundNames);
    const backgroundOptionsContainer = document.getElementById('backgroundOptionsContainer');
    if (document.getElementById('backgroundOptionsContainer').children.length <= 0) return; // only add backgrounds once
    backgroundOptionsContainer.innerHTML = '';
    backgroundNames.forEach((backgroundName) => {
        const img = document.createElement('img');
        img.classList.add('backgroundOption');
        img.src = 'pictures/backgrounds/' + backgroundName;
        img.onclick = () => {
            changeBackground(backgroundName);
        };
        backgroundOptionsContainer.appendChild(img);
    });
});
function changeBackground(backgroundName) {
    document.body.style.backgroundImage = 'url(pictures/backgrounds/' + backgroundName + ')';
    localStorage.setItem('lastBackground', backgroundName);
    document.getElementById('chooseBackground').style.display = 'none';
}

function toggleFullscreen() {
    const rfs = document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullScreen || document.documentElement.mozRequestFullScreen || document.documentElement.msRequestFullscreen;
    let fullscreenOn = document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement;
    if (fullscreenOn === undefined) fullscreenOn = false;
    //console.log('toggled fullscreen: ' + (fullscreenOn ? 'off' : 'on'));
    if (!fullscreenOn) rfs.call(document.documentElement);
    else document.exitFullscreen();
}
document.getElementById('fullscreen-button').onclick = () => {
    toggleFullscreen();
}
document.addEventListener("keydown", async (e) => {
  if (e.key === "F11") {
    e.preventDefault(); // Stops native browser F11 fullscreen mode
    toggleFullscreen();
  }
});

socket.on('not connected', () => {
    console.log('error: was not connected');
    reset();
    setTimeout(() => { socket.connect(); }, 300);
});

socket.on('game ended', () => {
    console.log('game stoped');
    let lastUsername = username;
    reset();
    username = lastUsername;
    alert('Spiel gestoppt.');
    usernameInput.value = username;
    console.log('Dein Username ist immernoch: ' + username + '.');
});
function reset() {
    nameDiv.style.display = 'block';
    readyDiv.style.display = 'none';
    gameDiv.style.display = 'none';
    leaveButton.hidden = true;
    document.getElementById('dealThreeMessage').style.display = 'none';
    document.getElementById('trumpfMessage').style.display = 'none';
    document.getElementById('dealTwoMessage').style.display = 'none';
    document.getElementById('tradeMessage').style.display = 'none';

    players = {};
    username = "";
    lastGameState = {};
    choosingTrumpf = false;
    tradeing = false;
    playing = false;
    debugGame = false;
    selectedTradingCards = [];
}

socket.on('update leaderboard', (leaderBoard) => {
    console.log(leaderBoard);
    leaderbordTable.innerHTML = "";
    for (let rowIndex = 0; rowIndex < Object.keys(leaderBoard).length; rowIndex++) {
        const tableRow = document.createElement('tr');
        if (rowIndex == 0) {
            const names = leaderBoard[rowIndex];
            for (let nameIndex = 0; nameIndex < Object.keys(names).length; nameIndex++) {
                const name = names[nameIndex];
                const tableHead = document.createElement('th');
                if (name === username) tableHead.style.backgroundColor = 'rgba(200,80,80,1)';
                tableHead.textContent = name;
                tableRow.appendChild(tableHead);
            }
        } else {
            const rowScores = leaderBoard[rowIndex];
            for (let scoreIndex = 0; scoreIndex < Object.keys(rowScores).length; scoreIndex++) {
                const tableData = document.createElement('td');
                tableData.textContent = rowScores[scoreIndex];
                tableRow.appendChild(tableData);
            }
        }
        leaderbordTable.appendChild(tableRow);
    }
});
socket.on('update trumpf', (trumpfColor) => {
    showTrumpf(trumpfColor);
});

socket.on('deal three', () => {
    if (debugGame) {
        console.log('simulate deal three btn pressed');
        socket.emit('start dealing three');
        return;
    }
    document.getElementById('dealThreeMessage').style.display = 'flex';
});
document.getElementById('dealThreeButton').onclick = () => {
    socket.emit('start dealing three');
    document.getElementById('dealThreeMessage').style.display = 'none';
}
socket.on('choose trumpf', () => {
    console.log('choose trumpf');
    if (debugGame) {
        socket.emit('set trumpf', Math.floor(Math.random() * 3)); // random 0-2
        return;
    }
    choosingTrumpf = true;
    document.getElementById('trumpfMessage').style.display = 'flex';
});
document.getElementById('theFourthButton').onclick = () => {
    choosingTrumpf = false;
    document.getElementById('trumpfMessage').style.display = 'none';
    socket.emit('set trumpf', 'theFouth');
    console.log('chose theFouth card');
}
function cardClicked(element) {
    let clickedIndex = parseInt(element.classList[0]);
    if (choosingTrumpf) {
        choosingTrumpf = false;
        document.getElementById('trumpfMessage').style.display = 'none';
        socket.emit('set trumpf', clickedIndex);
        console.log('index of chosen card: ' + clickedIndex);
    } else if (tradeing) {
        element.classList.toggle('selected');
        selectedTradingCards.includes(clickedIndex) ? selectedTradingCards.splice(selectedTradingCards.indexOf(clickedIndex), 1) : selectedTradingCards.push(clickedIndex);
        console.log('toggled ' + clickedIndex + '. card');
    } else if (playing) {
        socket.emit('play card', clickedIndex);
        console.log('played card: ' + element.innerHTML);
    } else {
        console.log('clicked on card and nothing happened');
    }
}

socket.on('deal two', () => {
    if (debugGame) {
        console.log('simulate deal two btn pressed');
        socket.emit('start dealing two');
        return;
    }
    document.getElementById('dealTwoMessage').style.display = 'flex';
});
document.getElementById('dealTwoButton').onclick = () => {
    socket.emit('start dealing two');
    document.getElementById('dealTwoMessage').style.display = 'none';
}
socket.on('trade', () => {
    selectedTradingCards = [];
    if (debugGame) {
        console.log('simulate no trading');
        socket.emit('enterTrade', [0, 2, 4]);
        return;
    }
    tradeing = true;

    if (lastGameState.currentPlayerName === username || Object.keys(lastGameState.otherPlayers).length <= 2) outButton.style.display = 'none';
    else outButton.style.display = 'inline-block';

    document.getElementById('tradeMessage').style.display = 'flex';
});
document.getElementById('tradeButton').onclick = () => {
    tradeing = false;
    document.getElementById('tradeMessage').style.display = 'none';
    console.log('trade cards: ' + selectedTradingCards)
    socket.emit('enterTrade', selectedTradingCards);
}
outButton.onclick = () => {
    for (const playerName in lastGameState.otherPlayers) {
        if (lastGameState.otherPlayers[playerName].handCount === 0 && username != playerName && lastGameState.currentPlayerName != playerName) {
            alert('Du musst leider mitspielen!');
            return;
        }
    }
    if (lastGameState.dealingPlayerName === username && !(Object.entries(lastGameState.otherPlayers).every((pair) => (pair[1] === 'you' || pair[1].traded || pair[0] === lastGameState.currentPlayerName)))) { // wenn du austeilender bist, und nicht alle vor dir getauscht haben(angenommen du hast getauscht), dann darfst du nicht raus gehen. Außnahme Trumpfspielen, weil er mitspielen muss
        alert('Es haben nicht alle getauscht!');
        return;
    }

    tradeing = false;
    document.getElementById('tradeMessage').style.display = 'none';
    console.log('you\'re out');
    socket.emit('not participating');
}
socket.on('lets go', () => {
    playing = true;
    centerDiv.innerHTML = '';
    centerDiv.appendChild(goText);
});
socket.on('not valid card', (cardIndex) => {
    const cardDiv = ownHandDiv.children[cardIndex].firstChild.firstChild;
    cardDiv.classList.add('notValid');
    setTimeout(() => { cardDiv.classList.remove('notValid') }, 1000);
});
socket.on('won', () => {
    playing = false;
    console.log('won');
    confirm('Du hast gewonnen!\nGlückwunsch!\nNochmal spielen?') ? playAgain() : reset();
});
socket.on('lost', () => {
    playing = false;
    console.log('lost');
    confirm('Du hast leider dieses mal verloren!\nNochmal spielen?') ? playAgain() : reset();
});
function playAgain() {
    console.log('next round');
    let lastUsername = username;
    reset();
    username = lastUsername;
    socket.emit('join room', { recivedName: username, roomInfo: 'any' }); // future: join same room when playAgain
    console.log('Dein Username ist immernoch: ' + username + '.');
    usernameInput.value = username;
    nameDiv.style.display = 'none';
    readyDiv.style.display = 'block';
}

socket.on('kicked', (reason) => {
    alert('Du wurdest gekickt!\nGrund: ' + reason + '\nBitte lade die Seite neu.');
    reset();
});

socket.on('game already running', () => { // needed?
    alert('Das Spiel läuft bereits!\nBitte warte bis es vorbei ist.');
});

socket.on('error', (error) => {
    console.log('ERROR: ' + error);
});

socket.on('update gameState', (backendGameState) => {
    console.log(backendGameState);
    lastGameState = backendGameState;
    username = backendGameState.yourName;
    debugGame = backendGameState.debugGame;
    createOwnHand(ownHandDiv, backendGameState);
    othersDiv.innerHTML = createOtherPlayers(backendGameState);
    createCenter(centerDiv, backendGameState);
    setState(backendGameState.state, backendGameState);
    showTrumpf(backendGameState.trumpfColor);
    currentPlayerColor(backendGameState);
});
function createOwnHand(hand, gameState) {
    if (gameState.currentPlayerName === username) {
        console.log('its your turn');
        if (!(hand.classList.contains('currentPlayer'))) hand.classList.add('currentPlayer');
    } else {
        if (hand.classList.contains('currentPlayer')) hand.classList.remove('currentPlayer');
    }

    if (JSON.stringify(gameState.ownHand) === JSON.stringify(lastHand)) return; // cannot simply conpare(==) two arrays because array instances are never the same

    lastHand = gameState.ownHand;
    hand.innerHTML = "";

    const numOfCards = gameState.ownHand.length;
    const degOfTilt = screen.width <= 600 ? 5 : 8.5;  // for mobile devices, tilt less (5deg) to fit the screen, otherwise tilt more (8.5deg) for better visibility
    for (let index = 0; index < numOfCards; index++) {
        // first layer: rotatingContainer
        let container = document.createElement('div');
        container.className = 'rotatingContainer';
        const tilt = degOfTilt * index - (degOfTilt * (numOfCards - 1) / 2) + 90;
        container.style = 'transform: rotate(' + (tilt.toString()) + 'deg);';
        // second layer: hoverAndRotateFix
        let fix = document.createElement('div');
        fix.className = 'hoverAndRotateFix';
        // third layer: card hand
        let card = document.createElement('div');
        card.onclick = (event) => cardClicked(event.target);
        card.className = index.toString() + ' card handCard';
        //card.classList.add('cardColor');
        //card.textContent = FrontendCard.toCardString(gameState.ownHand[index]);
        card.style.backgroundImage = 'url(' + FrontendCard.toImgUrl(gameState.ownHand[index]) + ')';

        fix.appendChild(card);
        container.appendChild(fix);

        hand.appendChild(container);
    }
}
function createOtherPlayers(gameState) {
    playerContainer = "";
    const numOfOtherPlayers = Object.keys(gameState.otherPlayers).length;
    const ownIndex = Object.keys(gameState.otherPlayers).findIndex(playerName => gameState.otherPlayers[playerName] === 'you');
    const degOfRotation = 360 / numOfOtherPlayers;
    for (let playerI = 0; playerI < numOfOtherPlayers; playerI++) {
        const playerName = Object.keys(gameState.otherPlayers)[playerI];
        const otherPlayer = gameState.otherPlayers[playerName];
        if (gameState.otherPlayers[playerName] === 'you') {
            rotations[username] = 0;
            continue;
        }
        const numOfCards = otherPlayer.handCount;
        const numOfStiche = otherPlayer.stichCount;
        // first layer: playerDiv
        let playerDiv = document.createElement('div');
        playerDiv.className = 'otherPlayer';
        const rotation = (degOfRotation * playerI * (-1)) + (degOfRotation * ownIndex);
        //console.log('rotation: ' + rotation+' because of: ('+degOfRotation+' * '+playerI+' * (-1)) + ('+degOfRotation+' * '+playerI+')');
        rotations[playerName] = rotation; // !!!
        playerDiv.style = 'transform: rotate(' + (rotation.toString()) + 'deg) translate(-300px) rotate(90deg) scale(0.8);';
        if (gameState.currentPlayerName === playerName) {
            console.log('current player: ' + playerName);
            playerDiv.classList.add('currentPlayer');
        }
        // second layer: playerHead
        let head = document.createElement('div');
        let playerNameH3 = document.createElement('h3');
        playerNameH3.className = 'playerName';
        playerNameH3.innerText = playerName + ' Stiche: ' + numOfStiche.toString();
        head.appendChild(playerNameH3);
        // second layer: otherHand
        let otherHand = document.createElement('div');
        otherHand.className = 'otherHand';

        const degOfTilt = 10;
        for (let index = 0; index < numOfCards; index++) {
            // first layer: rotatingContainer
            let container = document.createElement('div');
            container.className = 'rotatingContainer';
            const tilt = degOfTilt * index - (degOfTilt * (numOfCards - 1) / 2) + 90;
            container.style = 'transform: rotate(' + (tilt.toString()) + 'deg);';
            // second layer: rotateFix
            let fix = document.createElement('div');
            fix.className = 'rotateFix';
            // third layer: card
            let card = document.createElement('div');
            card.className = 'card';

            fix.appendChild(card);
            container.appendChild(fix);
            otherHand.appendChild(container);
        }

        playerDiv.appendChild(head);
        playerDiv.appendChild(otherHand);

        playerContainer += playerDiv.outerHTML;
    }
    return playerContainer;
}
function createCenter(center, gameState) {
    center.innerHTML = "";
    const numOfCards = gameState.center.length;
    for (let index = 0; index < numOfCards; index++) {
        const backendCard = gameState.center[index];
        const ownerName = players[backendCard.ownerId].name;
        // create one card div
        let card = document.createElement('div');
        card.className = 'card';
        // calculate rotation to see who played the card
        const cardRotation = rotations[ownerName];
        card.style = 'position: absolute; transform: rotate(' + (cardRotation.toString()) + 'deg)  translate(0, 35px);';
        //card.classList.add('cardColor');
        //card.textContent = FrontendCard.toCardString(gameState.center[index]);
        card.style.backgroundImage = 'url(' + FrontendCard.toImgUrl(backendCard) + ')';

        center.appendChild(card);
    }
}
function setState(state, gameState) {
    // hide everything
    nameDiv.style.display = 'none';
    readyDiv.style.display = 'none';
    gameDiv.style.display = 'none';
    document.getElementById('dealThreeMessage').style.display = 'none';
    document.getElementById('trumpfMessage').style.display = 'none';
    document.getElementById('dealTwoMessage').style.display = 'none';
    document.getElementById('tradeMessage').style.display = 'none';
    // show what is needed and set needed variables
    switch (state) {
        case 1:
            gameDiv.style.display = 'block';
            leaveButton.hidden = false;
            if (gameState.dealingPlayerName != username) return;
            //document.getElementById('dealTwoMessage').style.display = 'flex';
            break;
        case 2:
            gameDiv.style.display = 'block';
            leaveButton.hidden = false;
            if (gameState.currentPlayerName != username) return;
            console.log('currently coosing trumpf: ' + gameState.currentPlayerName + ' you: ' + username);
            choosingTrumpf = true;
            document.getElementById('trumpfMessage').style.display = 'flex';
            break;
        case 3:
            gameDiv.style.display = 'block';
            leaveButton.hidden = false;
            if (gameState.youTraded) return;
            tradeing = true;
            document.getElementById('tradeMessage').style.display = 'flex';
            if (gameState.currentPlayerName === username || Object.keys(gameState.otherPlayers).length === 2) outButton.style.display = 'none';
            else outButton.style.display = 'inline-block';
            break;
        case 4:
            gameDiv.style.display = 'block';
            leaveButton.hidden = false;
            playing = true;
            if (centerDiv.innerHTML === "") centerDiv.appendChild(goText);
            break;
        case 5:
            gameDiv.style.display = 'block';
            leaveButton.hidden = false;
            if (gameState.dealingPlayerName != username) return;
            //document.getElementById('dealThreeMessage').style.display = 'flex';
            break;
        case 6:
            readyDiv.style.display = 'block';
            break;
        default:
            nameDiv.style.display = 'block';
            break;
    }
}
function currentPlayerColor(gameState) {
    const firstRow = leaderbordTable.children[0].children;
    for (let nameIndex = 0; nameIndex < firstRow.length; nameIndex++) {
        if (firstRow[nameIndex].textContent === gameState.currentPlayerName) firstRow[nameIndex].style.color = 'rgba(9, 57, 177, 0.82)';
        else firstRow[nameIndex].style.color = 'rgb(0, 0, 0)';
    }
}

function showTrumpf(trumpfColor) {
    document.getElementById('theTrumpfDisplay').style.backgroundImage = 'url(' + FrontendCard.colorUrl(trumpfColor) + ')';
}

socket.onAny((eventName, ...args) => {
    //console.log("unknown event: " + eventName);
});

setTimeout(preloadCardImages, 1500);
// preload all card images
function preloadCardImages() {
    for (let color = 1; color <= 4; color++) {
        for (let number = 1; number <= 6; number++) {
            const img = new Image();
            img.src = FrontendCard.toImgUrl({number: number, color: color});
        }
    }
}

/* future chat feature
const form = document.getElementById('form');
const input = document.getElementById('input');
const messages = document.getElementById('messages');

form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (input.value) {
    socket.emit('chat message', input.value);
    input.value = '';
    }
});
socket.on('chat message', (msg) => {
    const item = document.createElement('li');
    item.textContent = msg;
    messages.appendChild(item);
    window.scrollTo(0, document.body.scrollHeight);
});
*/