"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const app_1 = require("./app");
const env_1 = require("./config/env");
const firestore_1 = require("./db/firestore");
const postgres_1 = require("./db/postgres");
const firestoreRepository_1 = require("./repositories/firestore/firestoreRepository");
const postgresRepository_1 = require("./repositories/relational/postgresRepository");
const chatService_1 = require("./services/chatService");
async function bootstrap() {
    const env = (0, env_1.loadEnv)();
    const pool = (0, postgres_1.createPostgresPool)(env.DATABASE_URL);
    await (0, postgres_1.initializePostgresSchema)(pool);
    const firestore = (0, firestore_1.initFirestore)(env);
    const relationalRepo = new postgresRepository_1.PostgresRepository(pool, env.AUTO_CREATE_USERS);
    const firestoreRepo = new firestoreRepository_1.FirestoreRepository(firestore);
    const chatService = new chatService_1.ChatService(relationalRepo, firestoreRepo);
    const app = (0, app_1.createApp)({ chatService });
    const server = app.listen(env.PORT, () => {
        console.log(`Chat backend listening on http://localhost:${env.PORT}`);
    });
    const shutdown = async (signal) => {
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
//# sourceMappingURL=server.js.map