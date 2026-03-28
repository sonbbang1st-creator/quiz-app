import { io } from 'socket.io-client';

const URL = import.meta.env.PROD ? window.location.origin : 'http://localhost:3001';
export const socket = io(URL, { 
  autoConnect: false,
  transports: ['websocket'],
  extraHeaders: {
    "Bypass-Tunnel-Reminder": "true"
  }
});
