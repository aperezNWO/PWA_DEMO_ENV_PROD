// chat.service.ts
import { Injectable, signal } from '@angular/core';
import { Observable, Subject, of } from 'rxjs';
import { ConfigService } from '../ConfigService/config.service';
import io from 'socket.io-client';

@Injectable({ providedIn: 'root' })
export class ChatService {
  private socket: any;
  private messages: any[] = [];
  onNewMessage = new Subject<any>();

  readonly connected = signal<boolean>(false);
  readonly connectionError = signal<string>('');

  constructor(configService: ConfigService) {
    const url = configService.getConfigValue('baseUrlNodeJsOcr');

    if (!url) {
      this.connectionError.set('Chat server URL is not configured.');
      return;
    }

    try {
      this.socket = io(url, {
        extraHeaders: {
          'Access-Control-Allow-Origin': '*'
        }
      });

      this.socket.on('connect', () => {
        this.connected.set(true);
        this.connectionError.set('');
      });

      this.socket.on('disconnect', (reason: string) => {
        this.connected.set(false);
        this.connectionError.set(`Disconnected from online server (${reason || 'connection lost'}).`);
      });

      this.socket.on('connect_error', (err: any) => {
        this.connected.set(false);
        const detail = err?.message ? `: ${err.message}` : '';
        this.connectionError.set(`Unable to reach online server${detail}.`);
      });

      this.socket.on('error', (err: any) => {
        const detail = err?.message ? `: ${err.message}` : '';
        this.connectionError.set(`Socket error${detail}.`);
      });

      this.socket.on('message', (message: any) => {
        try {
          this.messages.push(message);
          this.onNewMessage.next(message);
        } catch (err) {
          console.error('[ChatService] Error handling incoming message:', err);
        }
      });
    } catch (err: any) {
      this.connected.set(false);
      this.connectionError.set(
        `Failed to initialize Socket.io client${err?.message ? `: ${err.message}` : ''}.`
      );
      console.error('[ChatService] Socket initialization failed:', err);
    }
  }

  getMessages(): Observable<any[]> {
    return of(this.messages);
  }

  sendMessage(message: string): boolean {
    if (!this.socket) {
      this.connectionError.set('Online socket is not initialized.');
      return false;
    }

    try {
      this.socket.emit('message', message);
      return true;
    } catch (err: any) {
      this.connectionError.set(
        `Failed to send online message${err?.message ? `: ${err.message}` : ''}.`
      );
      console.error('[ChatService] sendMessage error:', err);
      return false;
    }
  }
}
