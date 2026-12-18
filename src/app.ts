import cors from 'cors';
import express, { Express } from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { createChatRouter } from './routes/chatRoutes';
import { createUserRouter } from './routes/userRoutes';
import { ChatService } from './services/chatService';

export interface AppDependencies {
  chatService: ChatService;
}

export function createApp({ chatService }: AppDependencies): Express {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  const userRouter = createUserRouter(chatService);
  app.use('/chat', createChatRouter(chatService));
  app.use('/user', userRouter);
  app.use('/users', userRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
