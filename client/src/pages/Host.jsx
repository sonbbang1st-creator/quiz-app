import { useState, useEffect, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { socket } from '../socket';

function Host() {
  const [roomCode, setRoomCode] = useState(null);
  const [players, setPlayers] = useState([]);
  const [gameState, setGameState] = useState('waiting'); // waiting, playing, results, ended
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [leaderboard, setLeaderboard] = useState([]);
  const [timeLeft, setTimeLeft] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  
  const [bgmEnabled, setBgmEnabled] = useState(false);
  
  const waitingAudioRef = useRef(new Audio('/quiz_waiting_room_bgm.mp3')); // 대기실용 밝고 신나는 음악
  const playingAudioRef = useRef(new Audio('/quiz_hurry_bgm.mp3')); // 문제풀이중 긴박한 음악
  const resultsAudioRef = useRef(new Audio('/quiz_mid_ranking_sting_calm.mp3')); // 중간 순위
  const endedAudioRef = useRef(new Audio('/quiz_final_ranking_fanfare.mp3')); // 최종 순위 팡파레
  
  const initialized = useRef(false);

  useEffect(() => {
    waitingAudioRef.current.loop = true;
    playingAudioRef.current.loop = true;
    resultsAudioRef.current.loop = true;
    endedAudioRef.current.loop = true;
  }, []);

  useEffect(() => {
    const allAudios = [waitingAudioRef, playingAudioRef, resultsAudioRef, endedAudioRef];
    
    if (!bgmEnabled) {
      allAudios.forEach(ref => ref.current.pause());
      return;
    }
    
    // 오디오 전환 로직
    let targetAudio = waitingAudioRef;
    if (gameState === 'playing') targetAudio = playingAudioRef;
    else if (gameState === 'results') targetAudio = resultsAudioRef;
    else if (gameState === 'ended') targetAudio = endedAudioRef;

    allAudios.forEach(ref => {
      if (ref !== targetAudio) ref.current.pause();
    });

    if (gameState !== 'waiting') {
      targetAudio.current.currentTime = 0; // 대기실 외의 효과음/음악은 항상 처음부터 재생
    }
    
    if (targetAudio.current.paused) {
      targetAudio.current.play().catch(e => console.log('BGM Play Error:', e));
    }
  }, [gameState, bgmEnabled]);

  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;

    // 1. 이벤트 리스너 등록
    const onRoomCreated = (code) => setRoomCode(code);
    const onPlayerJoined = (player) => {
      setPlayers(prev => {
        // 중복 방지 (같은 socketId가 이미 있으면 무시)
        if (prev.find(p => p.socketId === player.socketId)) return prev;
        return [...prev, player];
      });
    };
    const onPlayerLeft = (player) => setPlayers(prev => prev.filter(p => p.socketId !== player.socketId));
    const onQuestionStarted = (q) => {
      setCurrentQuestion(q);
      setGameState('playing');
      setTimeLeft(q.timeLimit);
      setShowDetails(false); // 문제 시작 시 토글 초기화
    };
    const onAllPlayersAnswered = () => {
      // 자동으로 결과창을 보고 싶다면 아래 주석을 해제할 수 있습니다.
      // socket.emit('showResults', { roomCode });
    };
    const onResultsShown = ({ leaderboard }) => {
      setLeaderboard(leaderboard);
      setGameState('results');
    };
    const onGameEnded = ({ players }) => {
      const sorted = Object.values(players).sort((a,b) => b.score - a.score);
      setLeaderboard(sorted);
      setGameState('results'); // 마지막 문제도 우선 정답/순위 화면을 보여줌
      
      // 조금 뒤에 ended 화면으로 넘어가게 하거나, 수동으로 넘김
      setTimeout(() => {
         setGameState('ended');
      }, 5000); 
    };
    const onError = (msg) => alert(msg);

    socket.on('roomCreated', onRoomCreated);
    socket.on('playerJoined', onPlayerJoined);
    socket.on('playerLeft', onPlayerLeft);
    socket.on('questionStarted', onQuestionStarted);
    socket.on('allPlayersAnswered', onAllPlayersAnswered);
    socket.on('resultsShown', onResultsShown);
    socket.on('gameEnded', onGameEnded);
    socket.on('error', onError);

    // 2. 연결 및 방 생성
    if (!socket.connected) {
      socket.connect();
    }
    
    // 방 생성은 딱 한 번만!
    socket.emit('createRoom');

    return () => {
      // 3. 언마운트 시 리스너 해제
      socket.off('roomCreated', onRoomCreated);
      socket.off('playerJoined', onPlayerJoined);
      socket.off('playerLeft', onPlayerLeft);
      socket.off('questionStarted', onQuestionStarted);
      socket.off('allPlayersAnswered', onAllPlayersAnswered);
      socket.off('resultsShown', onResultsShown);
      socket.off('gameEnded', onGameEnded);
      socket.off('error', onError);
      
      // 페이지를 떠날 때 방을 파괴하도록 연결 해제
      socket.disconnect();
      initialized.current = false;
    };
  }, []); // 의존성 배열을 비워 최초 1회만 실행

  useEffect(() => {
    let timer;
    if (gameState === 'playing' && timeLeft > 0) {
      timer = setInterval(() => {
        setTimeLeft(prev => prev - 1);
      }, 1000);
    } else if (gameState === 'playing' && timeLeft === 0) {
      socket.emit('showResults', { roomCode });
    }
    return () => clearInterval(timer);
  }, [gameState, timeLeft, roomCode]);

  const handleStartGame = () => {
    socket.emit('nextQuestion', { roomCode });
  };

  const handleNextQuestion = () => {
    socket.emit('nextQuestion', { roomCode });
  };

  const joinUrl = `${window.location.origin}/player/${roomCode}`;

  if (!roomCode) return <div className="app-container"><p className="text-4xl text-gradient">방 생성 중...</p></div>;

  return (
    <div className="host-layout" style={{ overflowY: 'auto', position: 'relative' }}>
      
      {/* BGM 컨트롤 버튼 */}
      <button 
         className="animate-fade-in"
         onClick={() => setBgmEnabled(!bgmEnabled)}
         style={{
            position: 'absolute', top: '1.5rem', left: '2rem', padding: '0.8rem 1.5rem', 
            borderRadius: '20px', fontSize: '1.2rem', zIndex: 100, cursor: 'pointer',
            backgroundColor: bgmEnabled ? 'var(--success-color)' : 'rgba(255,255,255,0.2)',
            color: 'white', border: 'none', boxShadow: '0 4px 6px rgba(0,0,0,0.3)',
            transition: 'all 0.3s', fontWeight: 'bold'
         }}
      >
         {bgmEnabled ? '🔊 BGM ON' : '🔈 BGM OFF'}
      </button>

      {gameState === 'waiting' && (
        <div className="glass-panel" style={{ padding: '2rem', textAlign: 'center', minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
          <h2 className="text-3xl font-black mb-2 py-2">참여자를 기다리는 중입니다...</h2>
          <div className="pin-display mb-4" style={{ fontSize: '4rem', padding: '0.5rem 2rem' }}>{roomCode}</div>
          
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem' }}>
            <div style={{ background: 'white', padding: '1rem', borderRadius: '16px' }}>
              <QRCodeSVG value={joinUrl} size={150} />
            </div>
          </div>
          
          <div style={{ flex: '1 1 auto', minHeight: '150px', marginBottom: '1.5rem', background: 'rgba(0,0,0,0.2)', borderRadius: '12px', padding: '1rem' }}>
            <h3 className="text-2xl mb-4">접속자 ({players.length}명)</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.8rem', justifyContent: 'center' }}>
              {players.map((p, idx) => (
                <div key={idx} className="glass-panel" style={{ padding: '0.5rem 1rem', fontSize: '1.2rem', animation: 'fadeInScale 0.3s' }}>
                  {p.name}
                </div>
              ))}
              {players.length === 0 && (
                <p className="text-muted" style={{ padding: '1rem' }}>아직 참여자가 없습니다. 모바일로 QR코드를 스캔하세요!</p>
              )}
            </div>
          </div>

          <button 
            className="btn btn-primary" 
            style={{ width: '100%', fontSize: '1.5rem', padding: '1.5rem', marginTop: 'auto' }}
            onClick={handleStartGame}
            disabled={players.length === 0}
          >
            퀴즈 시작하기
          </button>
        </div>
      )}

      {gameState === 'playing' && currentQuestion && (
        <div className="glass-panel" style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: '3rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} className="mb-6">
            <h3 className="text-2xl text-muted">문제 {currentQuestion.id}</h3>
            {currentQuestion.multiplier > 1 && (
              <div className="text-4xl font-black text-gradient" style={{ animation: 'pulse 1.5s infinite' }}>
                🔥 {currentQuestion.multiplier}배 찬스!
              </div>
            )}
            <div className="pin-display" style={{ fontSize: '3rem', padding: '0.5rem 2rem' }}>{timeLeft}</div>
          </div>
          
          <h2 className="text-6xl font-black mb-8 text-center animate-slide-up" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {currentQuestion.question}
          </h2>

          <button className="btn btn-secondary mb-4" onClick={() => socket.emit('showResults', { roomCode })}>
            수동으로 넘기기 (정답 확인/시간 종료)
          </button>

          {currentQuestion.type === 'multiple-choice' && (
            <div className="player-grid" style={{ height: '30vh', maxWidth: 'none' }}>
              {currentQuestion.options.map((opt, idx) => {
                const shapeClass = ['shape-red', 'shape-blue', 'shape-yellow', 'shape-green'][idx % 4];
                return (
                  <div key={idx} className={`${shapeClass} text-4xl font-black`} style={{ borderRadius: '16px', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', textAlign: 'center' }}>
                    {opt}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {gameState === 'results' && (
        <div className="glass-panel text-center" style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: '3rem' }}>
           
           <div className="mb-4 animate-slide-up" style={{ maxHeight: '25vh', display: 'flex', flexDirection: 'column' }}>
              <h2 className="text-4xl text-muted mb-2">정답은...</h2>
              {currentQuestion?.type === 'multiple-choice' && (
                <div>
                  <h1 className="text-6xl font-black" style={{ color: 'var(--success-color)', background: 'rgba(255,255,255,0.1)', display: 'inline-block', padding: '1rem 3rem', borderRadius: '16px' }}>
                    {currentQuestion.options[currentQuestion.answer]}
                  </h1>
                </div>
              )}
              {currentQuestion?.type === 'short-answer' && (
                <div style={{ overflowY: 'auto', flex: 1, paddingBottom: '0.5rem' }}>
                  <h1 className="text-4xl font-black" style={{ color: 'var(--success-color)', background: 'rgba(255,255,255,0.1)', display: 'inline-block', padding: '1rem 2rem', borderRadius: '16px', lineHeight: '1.4' }}>
                    {currentQuestion.answer.join(', ')}
                  </h1>
                </div>
              )}
           </div>

           <div style={{ width: '100%', height: '2px', background: 'rgba(255,255,255,0.2)', marginBottom: '2rem' }}></div>

           <h2 className="text-5xl font-black mb-6 text-gradient animate-slide-up">중간 순위</h2>
           
           {!showDetails ? (
             <div style={{ flex: 1, overflowY: 'auto', maxWidth: '800px', width: '100%', margin: '0 auto' }}>
                {leaderboard.map((p, idx) => (
                   <div key={idx} className="leaderboard-bar animate-fade-in" style={{ animationDelay: `${idx * 0.1}s` }}>
                      <div className="leaderboard-fill" style={{ width: `${(p.score / Math.max((leaderboard[0]?.score || 1), 1)) * 100}%` }}></div>
                      <div className="leaderboard-content">
                         <span>{idx + 1}. {p.name}</span>
                         <span>{p.score} 점</span>
                      </div>
                   </div>
                ))}
             </div>
           ) : (
              <div style={{ display: 'flex', gap: '2rem', flex: 1, minHeight: 0, width: '100%', textAlign: 'left' }}>
                 <div className="glass-panel" style={{ flex: 1, padding: '1.5rem', border: '2px solid rgba(80,200,120,0.5)', overflowY: 'auto' }}>
                    <h3 className="text-2xl mb-4" style={{ color: 'var(--success-color)' }}>🙆‍♂️ 정답자</h3>
                    {leaderboard.filter(p => p.lastIsCorrect).map((p, idx) => (
                       <div key={idx} className="text-xl mb-2">{p.name} (+{p.currentPoints || 0}점)</div>
                    ))}
                    {leaderboard.filter(p => p.lastIsCorrect).length === 0 && <p className="text-muted">없음</p>}
                 </div>
                 <div className="glass-panel" style={{ flex: 1, padding: '1.5rem', border: '2px solid rgba(255,107,107,0.5)', overflowY: 'auto' }}>
                    <h3 className="text-2xl mb-4" style={{ color: 'var(--danger-color)' }}>🙅‍♂️ 오답자</h3>
                    {leaderboard.filter(p => !p.lastIsCorrect && p.answered).map((p, idx) => {
                       let answerText = p.lastAnswer;
                       if (currentQuestion.type === 'multiple-choice' && !isNaN(parseInt(p.lastAnswer))) {
                          answerText = currentQuestion.options[parseInt(p.lastAnswer)] || '미제출';
                       }
                       return <div key={idx} className="text-xl mb-2">{p.name} (제출: <span style={{color: '#ffcccb'}}>{answerText || '미제출'}</span>)</div>
                    })}
                    {leaderboard.filter(p => !p.lastIsCorrect && p.answered).length === 0 && <p className="text-muted">없음</p>}
                 </div>
              </div>
           )}

           <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', marginTop: '2rem' }}>
              <button className="btn btn-secondary" style={{ padding: '1.5rem', fontSize: '1.2rem' }} onClick={() => setShowDetails(!showDetails)}>
                 {showDetails ? '⬅️ 순위판 보기' : '👀 정답/오답 상세 보기'}
              </button>
              <button className="btn btn-primary" style={{ padding: '1.5rem', fontSize: '1.5rem' }} onClick={handleNextQuestion}>
                 다음 문제 진행하기 ➡️
              </button>
           </div>
        </div>
      )}

      {gameState === 'ended' && (
        <div className="glass-panel text-center animate-slide-up" style={{ height: '100%', display: 'flex', flexDirection: 'column', padding: '3rem', justifyContent: 'center' }}>
           <h2 className="text-8xl font-black mb-6 text-gradient">최종 결과!</h2>
           
           <div style={{ marginBottom: '3rem' }}>
              <div className="text-6xl font-black" style={{ color: 'var(--warning-color)' }}>🥇 1위: {leaderboard[0]?.name}</div>
              {leaderboard[1] && <div className="text-4xl mt-4">🥈 2위: {leaderboard[1]?.name || '-'}</div>}
              {leaderboard[2] && <div className="text-4xl mt-2">🥉 3위: {leaderboard[2]?.name || '-'}</div>}
           </div>

           <h3 className="text-2xl mb-4">전체 순위</h3>
           <div style={{ maxHeight: '30vh', overflowY: 'auto', maxWidth: '600px', margin: '0 auto', textAlign: 'left' }}>
              {leaderboard.map((p, idx) => (
                 <div key={idx} className="mb-2" style={{ fontSize: '1.5rem', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '0.5rem' }}>
                    {idx + 1}. {p.name} - {p.score}점
                 </div>
              ))}
           </div>
        </div>
      )}
    </div>
  );
}

export default Host;
