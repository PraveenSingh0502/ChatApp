import { createApp } from './app';
import { loadEnv } from './config/env';
import { initFirestore } from './db/firestore';
import { createPostgresPool, initializePostgresSchema } from './db/postgres';
import { FirestoreRepository } from './repositories/firestore/firestoreRepository';
import { PostgresRepository } from './repositories/relational/postgresRepository';
import { ChatService } from './services/chatService';

async function bootstrap(): Promise<void> {
  const env = loadEnv();

  const pool = createPostgresPool(env.DATABASE_URL);
  await initializePostgresSchema(pool);

  const firestore = initFirestore(env);

  const relationalRepo = new PostgresRepository(pool, env.AUTO_CREATE_USERS);
  const firestoreRepo = new FirestoreRepository(firestore);
  const chatService = new ChatService(relationalRepo, firestoreRepo);

  const app = createApp({ chatService });

  const server = app.listen(env.PORT, () => {
    console.log(`Chat backend listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
