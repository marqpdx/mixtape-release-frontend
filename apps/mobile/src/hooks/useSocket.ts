// Mobile hook for the shared, authenticated socket connection.
import { useEffect, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { socketService } from '../services/socket/socketService';

export function useSocket() {
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let observedSocket: Socket | null = null;
    const handleConnect = () => setIsConnected(true);
    const handleDisconnect = () => setIsConnected(false);
    const observeSocket = () => {
      if (cancelled) return;
      const socket = socketService.getRawSocket();
      if (socket !== observedSocket) {
        observedSocket?.off('connect', handleConnect);
        observedSocket?.off('disconnect', handleDisconnect);
        observedSocket = socket;
        socket?.on('connect', handleConnect);
        socket?.on('disconnect', handleDisconnect);
      }
      setIsConnected(socket?.connected ?? false);
    };
    observeSocket();
    // Initialization is asynchronous: the socket may not exist on first render.
    void socketService.connect().then(observeSocket).catch(() => {
      if (!cancelled) {
        observeSocket();
        setIsConnected(false);
      }
    });
    return () => {
      cancelled = true;
      observedSocket?.off('connect', handleConnect);
      observedSocket?.off('disconnect', handleDisconnect);
    };
  }, []);

  return { isConnected, socket: socketService };
}
