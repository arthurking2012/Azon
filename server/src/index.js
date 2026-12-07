import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { PORT, UPLOAD_DIR, isOriginAllowed } from './config.js';
import { initDb, isUsingPostgres } from './db.js';
import authRoutes from './routes/authRoutes.js';
import quizRoutes from './routes/quizRoutes.js';
import dungeonRoutes from './routes/dungeonRoutes.js';
import collabRoutes from './routes/collabRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import backupRoutes from './routes/backupRoutes.js';
import uploadRoutes, { serveUploadedFile } from './routes/uploadRoutes.js';
import { ANIME_AVATARS } from './avatars.js';
import { setupSocketServer } from './realtime/socketManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIST = path.resolve(__dirname, '../../client/dist');

async function bootstrap() {
  await initDb();

  const app = express();
  const server = http.createServer(app);

  const corsOptions = {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) return callback(null, true);
      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
  };

  app.use(cors(corsOptions));
  app.use(express.json({ limit: '15mb' }));
  app.get('/uploads/:id', serveUploadedFile);
  app.use('/uploads', express.static(UPLOAD_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'azons-server',
      db: isUsingPostgres() ? 'postgres' : 'sqlite',
      time: new Date().toISOString(),
    });
  });

  app.get('/api/avatars', (_req, res) => {
    res.json({ avatars: ANIME_AVATARS });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/quizzes', quizRoutes);
  app.use('/api/dungeons', dungeonRoutes);
  app.use('/api/collab', collabRoutes);
  app.use('/api/profile', profileRoutes);
  app.use('/api/backup', backupRoutes);
  app.use('/api/upload', uploadRoutes);

  if (fs.existsSync(path.join(CLIENT_DIST, 'index.html'))) {
    app.use(express.static(CLIENT_DIST));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/') || req.path.startsWith('/uploads/')) {
        return next();
      }
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  const io = new SocketIOServer(server, {
    cors: corsOptions,
    pingInterval: 15000,
    pingTimeout: 25000,
  });
  app.set('io', io);
  setupSocketServer(io);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AZONS unified server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start AZONS server:', err);
  process.exit(1);
});
