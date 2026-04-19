const fs = require('fs');
const path = require('path');

// 질문 데이터 로드
let questions = [];
try {
  const dataPath = path.join(__dirname, 'data', 'questions.json');
  const data = fs.readFileSync(dataPath, 'utf8');
  questions = JSON.parse(data);
} catch (error) {
  console.error("Failed to load questions.json:", error);
}

// In-memory 게임 상태 저장소
const rooms = {};

function getQuestions() {
  return questions;
}

function generateRoomCode() {
  return Math.floor(1000 + Math.random() * 9000).toString(); // 4자리 숫자 방 코드
}

function initGameLogic(io, socket) {
  // 호스트: 방 생성
  socket.on('createRoom', () => {
    const roomCode = generateRoomCode();
    rooms[roomCode] = {
      hostId: socket.id,
      players: {},
      currentQuestionIndex: -1,
      startTime: null,
      status: 'waiting',
      currentQuestionData: null
    };
    socket.join(roomCode);
    console.log(`Room created: ${roomCode} by host: ${socket.id}`);
    socket.emit('roomCreated', roomCode);
  });

  // 플레이어: 방 접속
  socket.on('joinRoom', ({ roomCode, playerName }) => {
    const room = rooms[roomCode];
    if (room) {
      if (room.status === 'ended') {
        socket.emit('error', '게임이 이미 종료되었습니다.');
        return;
      }

      const existingPlayerEntry = Object.entries(room.players).find(([id, p]) => p.name === playerName);
      if (Object.keys(room.players).length >= 50 && !existingPlayerEntry) {
        socket.emit('error', '방의 최대 참가 인원(50명)이 초과되었습니다.');
        return;
      }
      
      socket.join(roomCode);
      
      // 유저 재접속 시 점수 데이터 승계
      if (existingPlayerEntry) {
         const oldSocketId = existingPlayerEntry[0];
         room.players[socket.id] = { ...room.players[oldSocketId] };
         if (oldSocketId !== socket.id) {
             delete room.players[oldSocketId];
         }
      } else {
         room.players[socket.id] = { name: playerName, score: 0, answered: false, currentPoints: 0, lastAnswer: null, lastIsCorrect: false };
      }

      console.log(`Player ${playerName} (${socket.id}) joined room ${roomCode}`);
      
      socket.emit('joined', { roomCode, playerName });
      io.to(room.hostId).emit('playerJoined', { socketId: socket.id, name: playerName, score: room.players[socket.id].score });

      // 게임 도중 접속 시 현재 문제 메타 데이터 전달
      if (room.status === 'playing' && room.currentQuestionData) {
         socket.emit('questionStarted', {
           id: room.currentQuestionData.id,
           type: room.currentQuestionData.type,
           question: room.currentQuestionData.question,
           options: room.currentQuestionData.options,
           timeLimit: room.currentQuestionData.timeLimit,
           multiplier: room.currentQuestionData.multiplier
         });
      } else if (room.status === 'results') {
         socket.emit('resultsShown');
      }

    } else {
      socket.emit('error', '존재하지 않는 방 번호입니다.');
    }
  });

  // 호스트: 다음 문제 시작 (또는 첫 문제 시작)
  socket.on('nextQuestion', ({ roomCode }) => {
    const room = rooms[roomCode];
    if (room && room.hostId === socket.id) {
      room.currentQuestionIndex++;
      const isLastQuestion = room.currentQuestionIndex >= questions.length;

      if (isLastQuestion) {
        room.status = 'ended';
        io.to(roomCode).emit('gameEnded', { players: room.players });
      } else {
        const q = questions[room.currentQuestionIndex];
        room.status = 'playing';
        room.startTime = Date.now();
        room.currentQuestionData = {
          answer: q.answer,
          type: q.type,
          timeLimit: q.timeLimit || 20,
          id: q.id,
          question: q.question,
          options: q.options,
          multiplier: q.multiplier || 1
        };

        // 문제 시작 전, 모든 플레이어의 상태 초기화
        for (const pid in room.players) {
          room.players[pid].answered = false;
          room.players[pid].currentPoints = 0;
          room.players[pid].lastAnswer = null;
          room.players[pid].lastIsCorrect = false;
        }

        // 호스트에게 답을 포함한 전체 정보를 전달 / 플레이어에게는 문제만 전달
        socket.emit('questionStarted', { ...q, multiplier: q.multiplier || 1 });
        
        socket.to(roomCode).emit('questionStarted', {
           id: q.id,
           type: q.type,
           question: q.question,
           options: q.options,
           timeLimit: q.timeLimit || 20,
           multiplier: q.multiplier || 1
        });
        
        console.log(`Room ${roomCode} started question idx: ${room.currentQuestionIndex}`);
      }
    }
  });

  // 호스트: 문제 결과 화면(리더보드) 표시 요청
  socket.on('showResults', ({ roomCode }) => {
     const room = rooms[roomCode];
     if (room && room.hostId === socket.id) {
       room.status = 'results';
       // 리더보드 데이터 정렬하여 호스트와 플레이어에게 모두 전달
       const leaderboard = Object.values(room.players).sort((a,b) => b.score - a.score);
       io.to(roomCode).emit('resultsShown', { leaderboard });
     }
  });

  // 플레이어: 정답 제출
  socket.on('submitAnswer', ({ roomCode, answer }) => {
    const room = rooms[roomCode];
    if (room && room.status === 'playing' && room.players[socket.id]) {
      const player = room.players[socket.id];
      if (player.answered) return; // 중복 제출 방지

      player.answered = true;
      const qData = room.currentQuestionData;
      const timeLimitMs = qData.timeLimit * 1000;
      const elapsedMs = Date.now() - room.startTime;
      let remainingMs = timeLimitMs - elapsedMs;
      if (remainingMs < 0) remainingMs = 0;

      // 정답 여부 체크
      let isCorrect = false;
      if (qData.type === 'multiple-choice') {
         // 객관식은 answer (index) 일치 여부 확인
         isCorrect = (answer === qData.answer);
      } else if (qData.type === 'short-answer') {
         // 주관식은 여러 정답 후보(배열) 중 하나라도 일치하면 정답 (모든 띄어쓰기 무시)
         isCorrect = qData.answer.some(ans => ans.replace(/\s+/g, '').toLowerCase() === String(answer).replace(/\s+/g, '').toLowerCase());
      }
      
      player.lastAnswer = answer;
      player.lastIsCorrect = isCorrect;

      if (isCorrect) {
         // 점수 로직: 기본점수 500 + 속도비례점수 최대 500 = 총 1000점 만점
         const ratio = remainingMs / timeLimitMs;
         const multiplier = qData.multiplier || 1;
         const points = Math.round(500 + (500 * ratio)) * multiplier;
         player.currentPoints = points;
         player.score += points;
      }

      // 플레이어에게 개별 정답 여부 전송
      socket.emit('answerResult', { isCorrect, currentPoints: player.currentPoints });
      
      // 모든 인원이 제출했는지 확인
      const allAnswered = Object.values(room.players).every(p => p.answered);
      if (allAnswered) {
         // 호스트에게 전원 제출 완료 알림 (결과 화면 전환 유도)
         io.to(room.hostId).emit('allPlayersAnswered');
      }
    }
  });
}

function handleDisconnect(io, socket) {
  for (const roomCode in rooms) {
    const room = rooms[roomCode];
    if (room.hostId === socket.id) {
      // 호스트가 연결 끊기면 방 파괴 및 참여자들에게 알림
      io.to(roomCode).emit('error', '호스트가 게임을 종료했습니다.');
      delete rooms[roomCode];
      console.log(`Room ${roomCode} destroyed due to host disconnect`);
    } else if (room.players[socket.id]) {
      // 플레이어가 연결 끊기면 방에서 제거
      const playerName = room.players[socket.id].name;
      delete room.players[socket.id];
      io.to(room.hostId).emit('playerLeft', { socketId: socket.id, name: playerName });
      console.log(`Player ${playerName} left room ${roomCode}`);
    }
  }
}

module.exports = {
  getQuestions,
  initGameLogic,
  handleDisconnect
};
