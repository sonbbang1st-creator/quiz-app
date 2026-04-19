import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { socket } from '../socket';
import { QRCodeSVG } from 'qrcode.react';

function Player() {
  const { roomCode: paramRoomCode } = useParams();
  
  const [roomCode, setRoomCode] = useState(paramRoomCode || '');
  const [playerName, setPlayerName] = useState('');
  const [isJoined, setIsJoined] = useState(false);
  const [gameState, setGameState] = useState('waiting'); // waiting, playing, feedback, results, ended
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [feedback, setFeedback] = useState(null); // { isCorrect, points }
  const [showInvite, setShowInvite] = useState(false);

  useEffect(() => {
    socket.connect();

    socket.on('joined', () => {
      setIsJoined(true);
    });

    socket.on('questionStarted', (q) => {
      setCurrentQuestion(q);
      setGameState('playing');
      setFeedback(null);
    });

    socket.on('answerResult', (data) => {
      setFeedback(data);
      setGameState('feedback');
    });

    socket.on('resultsShown', () => {
      setGameState('results');
    });

    socket.on('gameEnded', () => {
      setGameState('ended');
    });

    socket.on('error', (msg) => { alert(msg); });

    return () => {
      socket.disconnect();
    };
  }, []);

  const handleJoin = (e) => {
    e.preventDefault();
    if (roomCode && playerName) {
      socket.emit('joinRoom', { roomCode, playerName });
    }
  };

  const submitAnswer = (answerIdx) => {
    socket.emit('submitAnswer', { roomCode, answer: answerIdx });
    setGameState('waiting'); // 서버로부터 결과가 오기 전까지 대기 화면
  };

  const submitShortAnswer = (e) => {
    e.preventDefault();
    const answer = e.target.answer.value;
    socket.emit('submitAnswer', { roomCode, answer });
    setGameState('waiting');
  };

  const joinUrl = `${window.location.origin}/player/${roomCode}`;

  if (!isJoined) {
    return (
      <div className="app-container">
        <form onSubmit={handleJoin} className="glass-panel text-center animate-slide-up" style={{ padding: '3rem', maxWidth: '400px', width: '100%' }}>
          <h1 className="text-4xl font-black mb-6 text-gradient">준비 되셨나요?</h1>
          <input
            type="text"
            className="input-field mb-4"
            placeholder="PIN 번호"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value)}
            disabled={!!paramRoomCode}
            required
          />
          <input
            type="text"
            className="input-field mb-6"
            placeholder="닉네임 입력"
            value={playerName}
            onChange={(e) => setPlayerName(e.target.value)}
            required
            autoFocus
          />
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            입장하기
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="app-container" style={{ padding: '1rem', height: '100vh' }}>
      {gameState === 'waiting' && (
         <div className="glass-panel text-center animate-fade-in" style={{ padding: '3rem', width: '100%' }}>
            <h2 className="text-4xl font-black mb-4">호스트를 기다리고 있습니다.</h2>
            <p className="text-xl text-muted">눈을 들어 화면을 주시하세요!</p>
            <div className="mt-8">
               <div className="spinner" style={{ border: '4px solid rgba(255,255,255,0.1)', borderTop: '4px solid var(--primary-light)', borderRadius: '50%', width: '40px', height: '40px', animation: 'spin 1s linear infinite', margin: '0 auto' }}></div>
            </div>
         </div>
      )}

      {gameState === 'playing' && currentQuestion && (
         <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
            <div className="mb-4 text-center">
               <h3 className="text-2xl text-muted">정답을 선택하세요!</h3>
            </div>

            {currentQuestion.type === 'multiple-choice' && (
               <div className="player-grid" style={{ flex: 1, width: '100%', maxWidth: 'none', margin: 0, height: 'auto' }}>
                  {currentQuestion.options.map((_, idx) => {
                     const shapeClass = ['shape-red', 'shape-blue', 'shape-yellow', 'shape-green'][idx % 4];
                     return (
                        <button key={idx} className={`shape-btn ${shapeClass}`} onClick={() => submitAnswer(idx)}>
                           <div style={{ width: '40px', height: '40px', background: 'rgba(255,255,255,0.3)', borderRadius: idx===0 ? '50%' : idx===1 ? '0' : idx===2 ? '5px 5px 20px 20px' : '20px' }}></div>
                        </button>
                     );
                  })}
               </div>
            )}

            {currentQuestion.type === 'short-answer' && (
               <form onSubmit={submitShortAnswer} className="glass-panel" style={{ padding: '2rem', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center' }}>
                  <input
                     name="answer"
                     autoComplete="off"
                     type="text"
                     className="input-field mb-6"
                     placeholder="정답을 입력하세요"
                     style={{ fontSize: '2rem', padding: '1.5rem' }}
                     autoFocus
                  />
                  <button type="submit" className="btn btn-primary btn-lg" style={{ fontSize: '2rem', padding: '1.5rem' }}>
                     제출하기
                  </button>
               </form>
            )}
         </div>
      )}

      {gameState === 'feedback' && (
         <div className={`glass-panel text-center animate-fade-in`} style={{ padding: '3rem', width: '100%', backgroundColor: feedback?.isCorrect ? 'var(--success-color)' : 'var(--danger-color)' }}>
            <h2 className="text-6xl font-black mb-4">
               {feedback?.isCorrect ? '정답입니다! 🎉' : '틀렸습니다! 🥲'}
            </h2>
            {feedback?.isCorrect && (
               <p className="text-4xl font-black">+{feedback.currentPoints} 점</p>
            )}
            <p className="mt-8 text-xl">다음 문제를 기다리세요...</p>
         </div>
      )}

      {gameState === 'results' && (
         <div className="glass-panel text-center animate-fade-in" style={{ padding: '3rem', width: '100%' }}>
            <h2 className="text-4xl font-black mb-4">중간 확인 중...</h2>
            <p className="text-2xl pt-4">호스트 화면을 통해 순위를 확인하세요!</p>
         </div>
      )}

      {gameState === 'ended' && (
         <div className="glass-panel text-center animate-slide-up" style={{ padding: '4rem', width: '100%' }}>
            <h2 className="text-6xl font-black mb-4 text-gradient">퀴즈가 종료되었습니다!</h2>
            <p className="text-2xl mt-4">최종 순위를 화면에서 확인하세요 👏</p>
         </div>
      )}

      {showInvite && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100%', height: '100%', 
          backgroundColor: 'rgba(0,0,0,0.85)', display: 'flex', flexDirection: 'column', 
          justifyContent: 'center', alignItems: 'center', zIndex: 1000, padding: '2rem'
        }}>
          <div className="glass-panel text-center animate-slide-up" style={{ padding: '2rem', maxWidth: '350px', width: '100%' }}>
             <h2 className="text-3xl font-black mb-2 text-gradient">초대 / 복구 핀번호</h2>
             <p className="mb-4 text-muted">튕긴 친구에게 이 화면을 보여주세요!</p>
             <div className="pin-display mb-4" style={{ fontSize: '3rem', padding: '0.5rem 1rem' }}>{roomCode}</div>
             <div style={{ background: 'white', padding: '1rem', borderRadius: '16px', display: 'inline-block', marginBottom: '1.5rem' }}>
                <QRCodeSVG value={joinUrl} size={150} />
             </div>
             <button className="btn btn-primary" style={{ width: '100%' }} onClick={() => setShowInvite(false)}>닫기</button>
          </div>
        </div>
      )}

      {isJoined && (
        <button 
          className="btn btn-secondary" 
          style={{ position: 'fixed', bottom: '1rem', right: '1rem', padding: '0.5rem 1rem', fontSize: '1rem', borderRadius: '20px', zIndex: 100, boxShadow: '0 4px 6px rgba(0,0,0,0.3)' }}
          onClick={() => setShowInvite(true)}
        >
          🤝 친구 초대/복구
        </button>
      )}

      <style>{`
        @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}

export default Player;
