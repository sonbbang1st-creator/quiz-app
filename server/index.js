const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const gameLogic = require('./gameLogic');

const app = express();
app.use(cors());

// 프론트엔드 정적 파일 서빙
const clientDistPath = path.join(__dirname, '../client/dist');
app.use(express.static(clientDistPath));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  pingInterval: 10000,
  pingTimeout: 15000,
});

const PORT = process.env.PORT || 3001;

// 테스트용 라우트
app.get('/api/questions', (req, res) => {
  res.json(gameLogic.getQuestions());
});

// React Router 대응 (모든 기타 요청을 index.html로)
app.use((req, res, next) => {
  res.sendFile(path.join(clientDistPath, 'index.html'));
});

io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  gameLogic.initGameLogic(io, socket);

  socket.on('disconnect', () => {
    console.log(`User disconnected: ${socket.id}`);
    gameLogic.handleDisconnect(io, socket);
  });
});

server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
