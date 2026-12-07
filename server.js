// import libraries
const express = require('express');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { Server } = require('socket.io');
const crypto = require("crypto"); // future: maybe uuid
const randomId = () => crypto.randomBytes(8).toString("hex");
const randomRoomId = () => crypto.randomBytes(2).toString("hex");
const fs = require('fs');

// import local files
const { Card, createDeck, FARBE, WERT } = require('./classes/Card.js');
const { Game, STATES } = require('./classes/GameCore.js');
const Player = require('./classes/Player.js');
const Round = require('./classes/Round.js');
const Room = require('./classes/Room.js');

// create server
const app = express();
const server = createServer(app);
const io = new Server(server, {
  connectionStateRecovery: {}
});
// set port to predifined environment var or 3000
const port = process.env.PORT || 3000;

// make the public-folder public for files to refrerence eachother
app.use(express.static('public'));

// handle get request
app.get('/', (req, res) => {
  res.sendFile(join(__dirname, 'index.html'));
});

const sessions = {}; // sessionID: {userID, timeOfLastConnection, connected}
const expirationTimeInSec = 900 * 1000; // 900sec. * 1000ms = 15min.
// loop to check expired sessions
const intervalSession = setInterval(expirationCheck, 1000); //every second
// clearInterval(intervalSession);
function expirationCheck() {
  const rightNow = Date.now();
  for (const sessionID in sessions) {
    const session = sessions[sessionID];
    if (rightNow - session.timeOfLastConnection > expirationTimeInSec) {
      console.log('kicked: ' + sessionID + ' user: ' + session.userID + ' because of inactivity');
      if (session.userID && users[session.userID]) {
        getSocket(session.userID).emit('kicked', 'Inaktivität');
        const room = rooms[users[session.userID].roomID];
        room.removePlayer(users[session.userID].savedSocket);
        if (room.game.isRunning) io.to(room.id).emit('game ended');
        delete users[session.userID];
      }
      delete sessions[sessionID];
    }
  }
}

// globals
const rooms = {};
const users = {}; // userID: {name, roomID, savedSocket, isBot}
const nameSuggestions = ['Mattis', 'Peter', 'Thomas', 'Diter', 'Alex', 'Tine', 'Ute', 'Chistine', 'Hildegard', 'Kirsti', 'Nina', 'Mareike', 'Dennis', 'Gustav', 'Luka', 'Sara', 'Eberhard', 'Gerold', 'Gerlinde', 'Bregitte'];


// user authentification: sessionID(private, reconnection, validation), userID(public, for others)
io.use((socket, next) => {
  const sessionID = socket.handshake.auth.sessionID;
  if (sessionID && sessionID !== 'undefined') {
    // find existing session
    const session = sessions[sessionID];
    if (session) {
      socket.sessionID = sessionID;
      if (session.userID) socket.userID = session.userID;
      session.timeOfLastConnection = Date.now();

      console.log('user ' + sessionID + ' reconnected');

      return next();
    }
  }
  // create new IDs
  socket.sessionID = randomId();
  next();
});

io.on('connection', (socket) => {
  console.log('O a session ' + socket.sessionID + ' connected');

  // create new session
  if (!sessions[socket.sessionID]) {
    sessions[socket.sessionID] = {
      timeOfLastConnection: Date.now(),
      connected: true
    };
  }

  // send IDs
  socket.emit("session", {
    sessionID: socket.sessionID
  });

  // find game on reconnection
  for (const roomID in rooms) {
    const room = rooms[roomID];
    const reconnectingPlayer = room.game.players.find(player => player.id === socket.userID);
    if (reconnectingPlayer) {
      socket.join(roomID);
      users[socket.userID] = {
        name: reconnectingPlayer.name,
        roomID: roomID,
        savedSocket: socket
      }
      updatePlayersForOnePlayer(reconnectingPlayer);
      if (room.game.isRunning) {
        updateGameOnePlayer(reconnectingPlayer);
        sendLeaderboardToOne(reconnectingPlayer);
      }
      break;
    }
  }

  if (!users[socket.userID]) {
    // Returns a random integer for name list:
    let randomIndex = Math.floor(Math.random() * nameSuggestions.length);
    //name suggestion
    socket.emit('name suggestion', nameSuggestions[randomIndex]);
  }

  socket.on('join room', ({ recivedName, roomInfo }) => { // roomInfo: any for any room, id for specific, create for new
    if (!recivedName || Object.values(users).find(user => user.name === recivedName) != undefined) {
      socket.emit('joined room response', 'nameTaken');
      return;
    }

    let roomID;
    if (roomInfo === 'create') {
      roomID = createUniqueRoomID();
      rooms[roomID] = new Room(roomID);
    } else if (roomInfo === 'any') {
      let possibleRoomID;
      for (const testRoomID in rooms) {
        const room = rooms[testRoomID];
        if (room.game.isRunning || room.isFull) continue;
        possibleRoomID = testRoomID;
        break;
      }
      if (possibleRoomID) {
        roomID = possibleRoomID;
      } else {
        roomID = createUniqueRoomID();
        rooms[roomID] = new Room(roomID);
      }
    } else {
      if (!rooms[roomInfo]) {
        socket.emit('joined room response', 'roomNotFound');
        return;
      } else if (rooms[roomInfo].isFull) {
        socket.emit('joined room response', 'roomFull');
        return;
      } else if (rooms[roomInfo].game.isRunning) {
        socket.emit('joined room response', 'gameRunning');
        return;
      }
      roomID = roomInfo;
    }

    socket.userID = randomId();
    users[socket.userID] = {
      name: recivedName,
      roomID: roomID,
      savedSocket: socket
    };

    const addingResponse = rooms[roomID].addPlayer(socket, recivedName);
    if (addingResponse === 'roomFull') {
      socket.emit('joined room response', addingResponse);
      return;
    }
    socket.emit('joined room response', roomID);

    //socket.emit('game already running');

    sessions[socket.sessionID].userID = socket.userID;

    updatePlayers();
    console.log('user ' + socket.userID + ' joined room: ' + roomID + ' and set name to: ' + recivedName);


    console.log('all users: {');
    for (const id in users) {
      const user = users[id];
      console.log('  ' + id + ' : ' + user.name);
    }
    console.log('}');
  });
  socket.on('starting game', () => {
    const game = getGame();
    if (game.isRunning) { error('game already running'); return; }
    if (game.players.length < 2) return;
    startGame(false, game);
  });
  socket.on('starting debug game', () => {
    startGame(true, getGame());
  });
  function startGame(startAsDebug, game) {
    game.deck = createDeck();
    // send clients a start game event
    startAsDebug ? toPlayingPlayers('start debug game') : toPlayingPlayers('start game');
    startAsDebug ? game.Start(true) : game.Start(false);
    console.log('game started');

    sendLeaderboard();

    // update clients to show new empty game and sand first action: deal three
    updateGameStates();

    startPlaying(game);
  }
  function startPlaying(game) {
    if(game.dealingPlayer.isBot) {
      console.log(game.dealingPlayer.name + ' is dealing three');
      startDealingThree(game);
    } else {
      console.log('send deal three to the current player');
      getSocket(game.dealingPlayer.id).emit('deal three');
    }
  }
  socket.on('add bot', () => {
    const game = getGame();
    if (game.isRunning) return;
    const botName = 'bot' + Math.floor(Math.random() * 1000); // future theoretische namens dopplungen
    const botID = randomId();
    const roomID = getRoomID();
    users[botID] = {
      name: botName,
      roomID: roomID,
      savedSocket: null,
      isBot: true
    };

    const addingResponse = rooms[roomID].addBot(botID, botName);
    if (addingResponse === 'roomFull') {
      socket.emit('joined room response', addingResponse);
      return;
    }

    updatePlayers();
    console.log('added: ' + botName + ' to room: ' + roomID);

    console.log('all users: {');
    for (const id in users) {
      const user = users[id];
      console.log('  ' + id + ' : ' + user.name);
    }
    console.log('}');
  });
  socket.on('remove bot', () => {
    const game = getGame();
    if (game.isRunning) return;
    const botRemoveInfo = rooms[getRoomID()].removeBot();

    if(botRemoveInfo.removed) {
      updatePlayers();
      delete users[botRemoveInfo.botID];
    }
    console.log(botRemoveInfo.message);
  });

  socket.on('start dealing three', () => {
    const game = getGame();
    if (!game.isRunning) { error('game not running (deal three)'); return; }
    if (!(socket.userID === game.dealingPlayer.id)) { error('not dealing-player tried to deal three'); return; }
    console.log('current player (' + game.dealingPlayer.name + ') answered dealing three request');
    startDealingThree(game);
  });
  function startDealingThree(game) {
    game.dealThree();
    updateGameStates();

    if(game.trumpfPlayer.isBot) {
      console.log(game.trumpfPlayer.name + ' is choosing trumpf');
      setTrumpf(game.botEngine.chooseTrumpf(game.trumpfPlayer.hand), game);
    } else {
      console.log('send choose trumpf to next player');
      getSocket(game.trumpfPlayer.id).emit('choose trumpf');
    }
  }
  socket.on('set trumpf', (cardIndex) => {
    const game = getGame();
    if (!game.isRunning) { error('game not running (set trumpf)'); return; }
    if (!(socket.userID === game.trumpfPlayer.id)) { error('not trumpf-player tried to set trumpf'); return; }
    let trumpfColor;
    if (cardIndex === 'theFouth') {
      const fourthCard = game.theFourthCard();
      trumpfColor = fourthCard.color;
      game.center.push(fourthCard);
    } else {
      trumpfColor = game.trumpfPlayer.hand[cardIndex].color;
    }
    setTrumpf(trumpfColor, game);
  });
  function setTrumpf(trumpfColor, game) {
    console.log('current player (' + game.trumpfPlayer.name + ') set trumpf to: ' + Object.keys(FARBE)[trumpfColor - 1]);
    game.setTrumpfColor(trumpfColor);
    toPlayingPlayers('update trumpf', game.currentRound.trumpf);

    if(game.dealingPlayer.isBot) {
      console.log(game.dealingPlayer.name + ' is dealing two');
      startDealingTwo(game);
    } else {
      console.log('send deal two to the current player');
      getSocket(game.dealingPlayer.id).emit('deal two');
    }
  }
  
  socket.on('start dealing two', () => {
    const game = getGame();
    if (!game.isRunning) { error('game not running (deal two)'); return; }
    if (!(socket.userID === game.dealingPlayer.id)) { error('not dealing-player tried to deal two'); return; }
    console.log('current player (' + game.dealingPlayer.name + ') answered dealing two request');
    startDealingTwo(game);
  });
  function startDealingTwo(game) {
    game.dealTwo();
    updateGameStates();

    // players
    toPlayingPlayers('trade');
    // bots
    game.players.filter(player => player.isBot).forEach(botPlayer => {
      enterTrade(botPlayer, game.botEngine.chooseCardsToTrade(botPlayer.hand, game.currentRound.trumpf), game);
    });
  }
  socket.on('enterTrade', (indices) => {
    const game = getGame();
    if (!game.isRunning) { error('game not running (enterd trade)'); return; }
    let tradingPlayer = game.players.find((player) => player.id === socket.userID);
    if (!tradingPlayer) return;
    enterTrade(tradingPlayer, indices, game);
  });
  function enterTrade(player, indices, game) {
    const recivedCards = game.playerTrades(player, indices);
    console.log('player: ' + player.name + ' recived cards: ' + recivedCards.toString());

    updateGameStates();
    checkIfAllPlayersTraded(game);
  }
  socket.on('not participating', () => {
    const game = getGame();
    if (!game.isRunning) { error('game not running (not participating)'); return; }
    let tradingPlayer = game.players.find((player) => player.id === socket.userID);
    if (!(game.playerDoNotParticipate(tradingPlayer))) { error('not participating not worked'); return; }

    updateGameStates();
    sendLeaderboard();

    checkIfAllPlayersTraded(game);
  });
  function checkIfAllPlayersTraded(game) {
    if (!(game.players.every((player) => player.traded == true))) return;
    console.log('lets gooo!!!!!');
    game.state = STATES.PLAY;
    toPlayingPlayers('lets go');

    if(!(game.currentPlayer.isBot)) return;
    botPlayCard(game);
  }
  function botPlayCard(game) {
    let cardToPlay = game.botEngine.chooseCard(game.center, game.currentPlayer.hand, game.currentRound);
    console.log(game.currentPlayer.name + ' is playing card: ' + game.currentPlayer.hand[cardToPlay].toString());
    playCard(game.currentPlayer, cardToPlay, game);
  }

  socket.on('play card', (cardIndex) => {
    const game = getGame();
    if (!game.isRunning) { error('game not running (play card)'); return; }
    if (!(socket.userID === game.currentPlayer.id)) { error('not currentPlayer tried to play card'); return; }
    let playingPlayer = game.players.find((player) => player.id === socket.userID);
    console.log('player (' + playingPlayer + ') clicked card: ' + playingPlayer.hand[cardIndex].toString());

    playCard(playingPlayer, cardIndex, game);
  });
  function playCard(player, cardIndex, game) {
    let playingResponse = game.checkAndPlayCard(player, cardIndex);
    switch (playingResponse) {
      case 'played':
        updateGameStates();
        setTimeout(() => {
          game.triggerLastTurn(); // needed??
          updateGameStates();
          toPlayingPlayers('update trumpf', game.currentRound.trumpf); // needed??

          if(game.currentPlayer.isBot && game.state == STATES.PLAY) {
            botPlayCard(game);
          }
        }, 1500);
        break;
      case 'not your turn':
        // send message to socket  never reached because check above
        break;
      case 'not valid card':
        socket.emit('not valid card', cardIndex);
        break;
      case 'new round':
        updateGameStates();
        setTimeout(() => {
          game.triggerLastTurn();
          sendLeaderboard();
          updateGameStates();
          toPlayingPlayers('update trumpf', game.currentRound.trumpf);
          if (game.didSomeoneWin) {
            game.players.forEach(player => {
              if(!player.isBot) {
                player.score <= 0 ? getSocket(player.id).emit('won') : getSocket(player.id).emit('lost');
              }
            });
            //toPlayingPlayers('game ended');
            for (const player of game.players) {
              delete users[player.id];
              sessions[socket.sessionID].userID = null;
            }
            game.Stop();
            console.log('game ended');
          } else {
            startPlaying(game);
          }
        }, 1500);
        break;
      case 'too soon':
        console.log('player clicked too soon');
        break;
      default:
        console.log('error');
    }
  }
  ///...

  socket.on('request backgrounds', () => {
    const backgroundNames = fs.readdirSync('./public/pictures/backgrounds/');
    socket.emit('backgrounds', backgroundNames);
  });

  socket.on('leave game', () => {
    const roomID = getRoomID();
    const game = getGame();
    if (!game.isRunning) { error('game not running (leave game)'); return; }

    for (const player of game.players) {
      delete users[player.id];
    }
    game.Stop();

    io.to(roomID).emit('game ended');
  });

  socket.on('disconnect', (reason) => {
    if (socket.userID) {
      const game = getGame();
      if (game && !game.isRunning) {
        const room = rooms[getRoomID()];
        console.log(room.removePlayer(socket));
      }
      delete users[socket.userID];
      updatePlayers();
    }
    if (sessions[socket.sessionID]) sessions[socket.sessionID].connected = false;
    console.log('X a session ' + socket.sessionID + ' disconnected because of: ' + reason);
    if (false && Object.entries(game.players).findIndex(player => player.id === socket.userID) > -1 && game.isRunning) { // future: stop when session ended ::: rework compleatly
      game.Stop();
      toPlayingPlayers('game ended');
    }
    socket.sessionID = null;
    socket.userID = null;
  });

  socket.onAny((eventName, ...args) => {
    if (sessions[socket.sessionID] && (eventName === "request backgrounds" || eventName === 'join room' || sessions[socket.sessionID].userID)) {
      // refresh session
      sessions[socket.sessionID].timeOfLastConnection = Date.now();
      sessions[socket.sessionID].connected = true; // bug fixed: sessions[socket.sessionID].timeOfLastConnection.connected
    } else {
      socket.emit('not connected');
      socket.disconnect();
    }
  });

  // local helper functions because they need access to socket
  function updateGameStates() {
    const game = getGame();
    console.log('*** game state ***');
    console.log('Deck length: ' + game.deck.length);
    console.log('number of used cards: ' + game.used.length);
    //console.log('Deck: ' + game.deck.toString());
    game.players.forEach(player => {
      console.log(player.toString() + ' stiche: ' + player.stiche);
    });

    for (let playerIndex = 0; playerIndex < game.players.length; playerIndex++) {
      if (game.players[playerIndex].isBot) continue;
      let gameState = {};
      gameState.yourName = game.players[playerIndex].name;
      gameState.ownHand = game.players[playerIndex].hand;
      gameState.ownStiche = game.players[playerIndex].stiche;
      gameState.center = game.center;
      gameState.currentPlayerName = game.currentPlayer.name;
      gameState.dealingPlayerName = game.dealingPlayer.name;
      gameState.state = game.state;
      gameState.youTraded = game.players[playerIndex].traded;
      gameState.debugGame = game.debugGame;
      gameState.trumpfColor = game.currentRound.trumpf;
      let tempOtherPlayers = {};
      for (let otherPlayer = 0; otherPlayer < game.players.length; otherPlayer++) {
        if (otherPlayer === playerIndex) {
          tempOtherPlayers[game.players[otherPlayer].name] = 'you';
          continue;
        }
        tempOtherPlayers[game.players[otherPlayer].name] = {
          handCount: game.players[otherPlayer].hand.length,
          stichCount: game.players[otherPlayer].stiche,
          traded: game.players[otherPlayer].traded
        }
      }
      gameState.otherPlayers = tempOtherPlayers;
      getSocket(game.players[playerIndex].id).emit('update gameState', gameState);
    }
    console.log('*** game state end ***');
    // socket.emit their game state !!
    /*
    {
      eigene hand
      mitte
      andereSpieler {
        player 1  { anzahl hand    anzahl stiche }
        player 2   ...
      }
    }
    */
  }
  function updateGameOnePlayer(player) {
    const game = getGame();
    console.log('*** game state for one player ***');
    console.log('Deck length: ' + game.deck.length);
    console.log('number of used cards: ' + game.used.length);
    console.log(player.toString() + ' stiche: ' + player.stiche);

    let gameState = {};
    gameState.yourName = player.name;
    gameState.ownHand = player.hand;
    gameState.center = game.center;
    gameState.currentPlayerName = game.currentPlayer.name;
    gameState.dealingPlayerName = game.dealingPlayer.name;
    gameState.state = game.state;
    gameState.youTraded = player.traded;
    gameState.debugGame = game.debugGame;
    gameState.trumpfColor = game.currentRound.trumpf;
    let tempOtherPlayers = {};
    for (let otherPlayer = 0; otherPlayer < game.players.length; otherPlayer++) {
      if (game.players[otherPlayer].id == player.id) {
        tempOtherPlayers[game.players[otherPlayer].name] = 'you';
        continue;
      }
      tempOtherPlayers[game.players[otherPlayer].name] = {
        handCount: game.players[otherPlayer].hand.length,
        stichCount: game.players[otherPlayer].stiche,
        traded: game.players[otherPlayer].traded
      }
    }
    gameState.otherPlayers = tempOtherPlayers;
    getSocket(player.id).emit('update gameState', gameState);
    console.log('*** game state end ***');
  }

  function toPlayingPlayers(eventMessage, optionalData) {
    const game = getGame();
    // can be reworked if players are in a room
    if (optionalData) {
      game.players.filter(p => !p.isBot).forEach(player => getSocket(player.id).emit(eventMessage, optionalData));
    } else {
      game.players.filter(p => !p.isBot).forEach(player => getSocket(player.id).emit(eventMessage));
    }
  }

  // log leaderboard and send update event to all
  function sendLeaderboard() {
    const game = getGame();
    game.updateLeaderboard();
    console.log(game.leaderboard);
    toPlayingPlayers('update leaderboard', game.leaderboard);
  }
  function sendLeaderboardToOne(player) {
    const game = getGame();
    getSocket(player.id).emit('update leaderboard', game.leaderboard);
  }

  function updatePlayers() {
    // future: const roomID = getRoomID();
    if (getRoomID() === undefined) return;
    if (getGame() === undefined) return;
    io.to(getRoomID()).emit('update players', { backendPlayers: getPlayerNameAndID(), roomID: getRoomID() });
  }
  function updatePlayersForOnePlayer(player) {
    getSocket(player.id).emit('update players', getPlayerNameAndID());
  }

  function getPlayerNameAndID() {
    const game = getGame();
    let tempPlayers = {};
    for (const player of game.players) {
      tempPlayers[player.id] = { name: player.name, isBot: users[player.id].isBot ? true : false };
    }
    //console.log('players: ' + JSON.stringify(tempPlayers));
    return tempPlayers;
  }

  function getGame() {
    if (!socket.sessionID) { error('sessionID not found (get game)'); return; }
    if (!sessions[socket.sessionID]) { error('session not found (get game)'); return; }
    const userID = sessions[socket.sessionID].userID;
    if (!userID) { error('userID in sessions not found (get game)'); return; }
    if (!users[userID]) { error('user not found (get game)'); return; }
    if (!users[userID].roomID) { error('roomID in user not found (get game)'); return; }
    if (!rooms[users[userID].roomID]) { error('room not found (get game)'); return; }
    return rooms[users[userID].roomID].game;
  }
  function getRoomID() {
    if (!socket.sessionID) { error('sessionID not found (get room)'); return; }
    if (!sessions[socket.sessionID]) { error('session not found (get room)'); return; }
    const userID = sessions[socket.sessionID].userID;
    if (!userID) { error('userID in sessions not found (get room)'); return; }
    if (!users[userID]) { error('user not found (get room)'); return; }
    if (!users[userID].roomID) { error('roomID in user not found (get room)'); return; }
    return users[userID].roomID;
  }

  /* future chat feature
  socket.on('chat message', (msg) => {
    console.log('message: ' + msg);
    io.emit('chat message', msg);
  });
  */
});

// helper functions
function error(message) {
  console.log('ERROR: ' + message);
  io.emit('error', message);
}

function getSocket(recivingId) {
  return users[recivingId].savedSocket;
}

function createUniqueRoomID() {
  let roomID = randomRoomId();
  for (let trys = 0; rooms[roomID]; trys++) {
    if (trys > 100) throw new Error('could not create unique roomID after 100 tries');
    roomID = randomRoomId();
  }
  return roomID;
}


// Dashboard
app.get('/dash', (req, res) => {
  const rightNow = Date.now();
  let dashboardHTML = '';
  dashboardHTML += '<title>Dashboard</title>';
  dashboardHTML += '<p>online users (clientsCount): ' + io.engine.clientsCount + ' online users (sockets.size): ' + io.of("/").sockets.size + '<p>';
  dashboardHTML += '<p>room count: ' + Object.keys(rooms).length + '<p>';
  dashboardHTML += '<p>sessions: {<br>';
  for (const sessionID in sessions) {
    const session = sessions[sessionID];
    const elapsed = new Date(rightNow - session.timeOfLastConnection);
    dashboardHTML += '&nbsp;&nbsp;' + sessionID + ' { ' + session.userID + ' : ' + elapsed.getMinutes() + ':' + elapsed.getSeconds() + ' }<br>';
  }
  dashboardHTML += '}<p>';
  dashboardHTML += '<p>users: {<br/>';
  for (const userID in users) {
    const user = users[userID];
    dashboardHTML += '&nbsp;&nbsp;' + userID + ' : ' + user.name + ' : ' + user.roomID + '<br/>';
  }
  dashboardHTML += '}<p>';
  dashboardHTML += '<p>rooms: {<br/>';
  for (const roomID in rooms) {
    const room = rooms[roomID];
    dashboardHTML += '&nbsp;&nbsp;<b>' + roomID + '</b> {<br/>';
    for (const player of room.game.players) {
      dashboardHTML += '&nbsp;&nbsp;&nbsp;&nbsp;' + player.id + ' : ' + player.name + '<br/>';
    }
    dashboardHTML += '&nbsp;&nbsp;}<br/>';
  }
  dashboardHTML += '}<p>';
  res.send(dashboardHTML);
});

// IP feature
app.set('trust proxy', true);
app.get('/ip', (req, res) => {
  var ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
  res.send('requestIP: ' + req.ips);
  console.log('new user: ' + ip.split(',')[0]);
});

// server listening on Port 3000(default set in environment variables)
server.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});