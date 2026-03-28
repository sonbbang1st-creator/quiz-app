import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

function Home() {
  const [roomCode, setRoomCode] = useState('');
  const navigate = useNavigate();

  const handleJoin = (e) => {
    e.preventDefault();
    if (roomCode.trim()) {
      navigate(`/player/${roomCode}`);
    }
  };

  return (
    <div className="app-container">
      <div className="glass-panel text-center animate-slide-up" style={{ padding: '3rem', maxWidth: '500px', width: '100%' }}>
        <h1 className="text-6xl font-black mb-2 text-gradient">QuizApp</h1>
        <p className="text-muted mb-8 text-xl">실시간 인터랙티브 퀴즈 플랫폼</p>
        
        <form onSubmit={handleJoin} className="mb-6">
          <input
            type="text"
            className="input-field mb-4"
            placeholder="PIN 번호를 입력하세요"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value)}
            maxLength={4}
          />
          <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
            참여하기 (Play)
          </button>
        </form>

        <div style={{ margin: '2rem 0', opacity: 0.5 }}>OR</div>
        
        <button onClick={() => navigate('/host')} className="btn btn-secondary" style={{ width: '100%' }}>
          호스트로 방 만들기 (Host)
        </button>
      </div>
    </div>
  );
}

export default Home;
