import { Router } from 'express';
import { z } from 'zod';
import { parseWithSchema } from '../middleware/validate';
import { ChatService } from '../services/chatService';

const idSchema = z.string().trim().min(1).max(128);

const upsertUserBodySchema = z.object({
  id: idSchema.optional(),
  username: z.string().trim().min(1).max(100),
  displayName: z.string().trim().max(150).nullable().optional(),
  email: z.string().email().max(255).nullable().optional(),
});

export function createUserRouter(chatService: ChatService): Router {
  const router = Router();

  // Create or update a user in PostgreSQL
  router.post('/', async (req, res) => {
    const input = parseWithSchema(upsertUserBodySchema, req.body);
    const user = await chatService.upsertUser(input);
    res.status(201).json({ user });
  });

  // List all users
  router.get('/', async (_req, res) => {
    const users = await chatService.listUsers();
    res.status(200).json({ count: users.length, users });
  });

  // Get a user by ID
  router.get('/:userId', async (req, res) => {
    const userId = parseWithSchema(idSchema, req.params.userId);
    const user = await chatService.getUserById(userId);
    res.status(200).json({ user });
  });

  // 6. List User Chats (GET /user/:userId/chats)
  router.get('/:userId/chats', async (req, res) => {
    const userId = parseWithSchema(idSchema, req.params.userId);
    const chats = await chatService.listUserChats(userId);
    res.status(200).json({
      userId,
      count: chats.length,
      chats,
    });
  });

  return router;
}
