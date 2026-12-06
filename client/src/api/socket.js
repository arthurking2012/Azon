import { io } from 'socket.io-client';
import { WS_BASE } from '../config.js';
import { getStoredToken } from './http.js';

let socketInstance = null;

export function getSocket() {
  if (!socketInstance) {
    socketInstance = io(WS_BASE, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      auth: { token: getStoredToken() || undefined },
    });
  }
  return socketInstance;
}

export function refreshSocketAuth() {
  const sock = getSocket();
  sock.auth = { token: getStoredToken() || undefined };
  if (sock.connected) {
    sock.disconnect().connect();
  } else {
    sock.connect();
  }
  return sock;
}

export function emitAck(event, payload) {
  const sock = getSocket();
  return new Promise((resolve, reject) => {
    sock.emit(event, payload, (response) => {
      if (response?.error) {
        reject(new Error(response.error));
      } else {
        resolve(response || {});
      }
    });
  });
}
