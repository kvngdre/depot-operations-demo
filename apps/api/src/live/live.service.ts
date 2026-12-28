import {
  type BeforeApplicationShutdown,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { type IncomingMessage, type Server, STATUS_CODES } from 'node:http';
import type { Duplex } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import { Client } from 'pg';
import { type WebSocket, WebSocketServer } from 'ws';
import type { CurrentUserData } from '../auth/auth.types';
import { readSessionToken } from '../auth/session-cookie';
import { SessionsService } from '../auth/sessions.service';
import { ApiEnv } from '../config/env';
import { type Announcement, CHANNEL, mayHear } from './announcements';

export const MAX_CONNECTIONS = 500;
export const MAX_PER_SESSION = 10;
/** Tells the browser that its session has ended. Codes from 4000 are free for applications. */
export const SIGNED_OUT = 4401;
const CHECK_MS = 25_000;
const RETRY_MS = 1_000;

interface Connection {
  socket: WebSocket;
  token: string;
  user: CurrentUserData;
  answered: boolean;
}

/**
 * Tells open pages that something changed, so that they load their data again. A message never
 * carries the data itself: pages fetch it through the normal routes, where roles are checked.
 */
@Injectable()
export class LiveService implements OnApplicationBootstrap, BeforeApplicationShutdown {
  private readonly server = new WebSocketServer({ noServer: true, maxPayload: 1_024 });
  private readonly connections = new Set<Connection>();
  private readonly stopping = new AbortController();
  private listener?: Client;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly adapter: HttpAdapterHost,
    private readonly sessions: SessionsService,
    private readonly env: ApiEnv,
  ) {}

  onApplicationBootstrap(): void {
    const http = this.adapter.httpAdapter.getHttpServer() as Server;
    http.on('upgrade', (request, socket, head) => void this.connect(request, socket, head));
    this.timer = setInterval(() => void this.checkConnections(), CHECK_MS);
    void this.listen();
  }

  /** The HTTP server cannot close while these are open. */
  async beforeApplicationShutdown(): Promise<void> {
    this.stopping.abort();
    clearInterval(this.timer);
    for (const { socket } of this.connections) socket.terminate();
    await this.listener?.end();
  }

  /**
   * Nest's guards run for routes, not for this kind of request, so the checks are made here. The
   * Origin check stops another site from opening a connection with a visitor's cookie.
   */
  private async connect(request: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    socket.on('error', () => socket.destroy());
    const refuse = (status: number) =>
      socket.end(
        `HTTP/1.1 ${status} ${STATUS_CODES[status]}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
      );

    if (request.url?.split('?')[0] !== '/live') return void refuse(404);
    if (request.headers.origin !== this.env.WEB_ORIGIN) return void refuse(403);
    const token = readSessionToken(request);
    if (!token) return void refuse(401);
    let user: CurrentUserData | undefined;
    try {
      user = await this.sessions.findUser(token);
    } catch {
      return void refuse(503);
    }
    if (!user) return void refuse(401);

    const own = [...this.connections].filter((connection) => connection.token === token);
    if (own.length >= MAX_PER_SESSION) return void refuse(429);
    if (this.connections.size >= MAX_CONNECTIONS || this.stopping.signal.aborted) {
      return void refuse(503);
    }
    this.server.handleUpgrade(request, socket, head, (opened) => this.add(opened, token, user));
  }

  private add(socket: WebSocket, token: string, user: CurrentUserData): void {
    const connection: Connection = { socket, token, user, answered: true };
    this.connections.add(connection);
    socket.on('close', () => this.connections.delete(connection));
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => (connection.answered = true));
    // Browsers have nothing to say here.
    socket.on('message', () => socket.close(1008));
  }

  /** Drops connections that went silent, and those whose session has ended or account is disabled. */
  async checkConnections(): Promise<void> {
    for (const connection of [...this.connections]) {
      if (!connection.answered) {
        connection.socket.terminate();
        continue;
      }
      connection.answered = false;
      connection.socket.ping();
      try {
        const user = await this.sessions.findUser(connection.token);
        if (user) connection.user = user;
        else connection.socket.close(SIGNED_OUT);
      } catch {
        // The database is away. The next round checks again.
      }
    }
  }

  private send(announcement: Announcement): void {
    const message = JSON.stringify({ changed: announcement.changed });
    for (const { socket, user } of this.connections) {
      if (mayHear(user, announcement)) socket.send(message);
    }
  }

  /** Needs a connection of its own, because a pooled one would not stay on the channel. */
  private async listen(): Promise<void> {
    const { signal } = this.stopping;
    while (!signal.aborted) {
      const client = new Client({
        connectionString: this.env.DATABASE_URL,
        connectionTimeoutMillis: 5_000,
        keepAlive: true,
      });
      this.listener = client;
      const ended = new Promise((resolve) => client.once('end', resolve));
      client.on('error', (error) =>
        console.error('Live updates lost the database:', error.message),
      );
      client.on('notification', ({ payload }) => this.send(JSON.parse(payload!) as Announcement));
      try {
        await client.connect();
        await client.query(`listen ${CHANNEL}`);
        // Pages may have missed something while nobody was listening.
        this.send({ changed: 'everything' });
        await ended;
      } catch {
        void client.end().catch(() => undefined);
      }
      await sleep(RETRY_MS, undefined, { signal }).catch(() => undefined);
    }
  }
}
