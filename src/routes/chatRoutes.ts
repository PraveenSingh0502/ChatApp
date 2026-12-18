import { Router } from 'express';
import { z } from 'zod';
import { parseWithSchema } from '../middleware/validate';
import { ChatService } from '../services/chatService';

const idSchema = z.string().trim().min(1).max(128);
const uuidSchema = z.string().uuid('Invalid chatId UUID format');

const createChatBodySchema = z.object({
  userAId: idSchema,
  userBId: idSchema,
});

const sendMessageBodySchema = z.object({
  senderId: idSchema,
  text: z.string().trim().min(1, 'Message text is required').max(10000),
});

const getMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  order: z.enum(['asc', 'desc']).default('asc'),
  before: z.string().optional(),
  userId: idSchema.optional(),
});

const markReadBodySchema = z.object({
  userId: idSchema,
});

const updateLastSeenBodySchema = z.object({
  userId: idSchema,
  messageId: z.string().trim().min(1).max(128),
});

const createGroupBodySchema = z.object({
  name: z.string().trim().min(1).max(150),
  creatorId: idSchema,
  memberIds: z.array(idSchema).min(1),
});

const addMembersBodySchema = z.object({
  actorId: idSchema,
  memberIds: z.array(idSchema).min(1),
});

const removeMemberInputSchema = z.object({
  actorId: idSchema.optional(),
});

const renameGroupBodySchema = z.object({
  actorId: idSchema,
  name: z.string().trim().min(1).max(150),
});

const editMessageBodySchema = z.object({
  senderId: idSchema,
  text: z.string().trim().min(1).max(10000),
});

const deleteMessageInputSchema = z.object({
  senderId: idSchema,
});

export function createChatRouter(chatService: ChatService): Router {
  const router = Router();

  // 1. Create or Get 1:1 Chat
  router.post('/create', async (req, res) => {
    const { userAId, userBId } = parseWithSchema(createChatBodySchema, req.body);
    const { chat, created } = await chatService.createOrGetDirectChat(
      userAId,
      userBId
    );
    res.status(created ? 201 : 200).json({
      chatId: chat.id,
      created,
      chat,
    });
  });

  // Bonus: Create Group Chat
  router.post('/group', async (req, res) => {
    const { name, creatorId, memberIds } = parseWithSchema(
      createGroupBodySchema,
      req.body
    );
    const chat = await chatService.createGroupChat(name, creatorId, memberIds);
    res.status(201).json({
      chatId: chat.id,
      chat,
    });
  });

  // Bonus: Get Chat Details
  router.get('/:chatId', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const chat = await chatService.getChatById(chatId);
    res.status(200).json({ chat });
  });

  // Bonus: Rename Group Chat
  router.patch('/:chatId', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const { actorId, name } = parseWithSchema(renameGroupBodySchema, req.body);
    const chat = await chatService.updateGroupName(chatId, actorId, name);
    res.status(200).json({ chat });
  });

  // Bonus: Add Members to Group Chat
  router.post('/:chatId/members', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const { actorId, memberIds } = parseWithSchema(
      addMembersBodySchema,
      req.body
    );
    const chat = await chatService.addGroupMembers(chatId, actorId, memberIds);
    res.status(200).json({ chat });
  });

  // Bonus: Remove or Leave Member from Group Chat
  router.delete('/:chatId/members/:userId', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const targetUserId = parseWithSchema(idSchema, req.params.userId);
    const bodyOrQuery = parseWithSchema(removeMemberInputSchema, {
      actorId:
        (req.body as { actorId?: unknown } | undefined)?.actorId ??
        req.query.actorId,
    });
    const actorId = bodyOrQuery.actorId ?? targetUserId;
    const chat = await chatService.removeGroupMember(
      chatId,
      actorId,
      targetUserId
    );
    res.status(200).json({ chat });
  });

  // 2. Send Message
  router.post('/:chatId/message/send', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const { senderId, text } = parseWithSchema(sendMessageBodySchema, req.body);
    const message = await chatService.sendMessage(chatId, senderId, text);
    res.status(201).json({
      messageId: message.id,
      message,
    });
  });

  // 3. Get Messages (ordered by timestamp)
  router.get('/:chatId/messages', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const query = parseWithSchema(getMessagesQuerySchema, req.query);
    const messages = await chatService.getMessages(
      chatId,
      {
        limit: query.limit,
        order: query.order,
        before: query.before,
      },
      query.userId
    );
    res.status(200).json({
      chatId,
      count: messages.length,
      messages,
    });
  });

  // 4. Mark Message Read
  router.post('/:chatId/message/:messageId/read', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const messageId = parseWithSchema(idSchema, req.params.messageId);
    const { userId } = parseWithSchema(markReadBodySchema, req.body);
    const message = await chatService.markMessageRead(
      chatId,
      messageId,
      userId
    );
    res.status(200).json({ message });
  });

  // Bonus: Edit Message
  router.patch('/:chatId/message/:messageId', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const messageId = parseWithSchema(idSchema, req.params.messageId);
    const { senderId, text } = parseWithSchema(editMessageBodySchema, req.body);
    const message = await chatService.editMessage(
      chatId,
      messageId,
      senderId,
      text
    );
    res.status(200).json({ message });
  });

  // Bonus: Delete Message
  router.delete('/:chatId/message/:messageId', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const messageId = parseWithSchema(idSchema, req.params.messageId);
    const { senderId } = parseWithSchema(deleteMessageInputSchema, {
      senderId:
        (req.body as { senderId?: unknown } | undefined)?.senderId ??
        req.query.senderId,
    });
    const message = await chatService.deleteMessage(
      chatId,
      messageId,
      senderId
    );
    res.status(200).json({ message });
  });

  // 5. Update Last Seen Message
  router.post('/:chatId/lastseen', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const { userId, messageId } = parseWithSchema(
      updateLastSeenBodySchema,
      req.body
    );
    const lastSeen = await chatService.updateLastSeen(
      chatId,
      userId,
      messageId
    );
    res.status(200).json({ lastSeen });
  });

  // Helper: Get Last Seen states for a chat
  router.get('/:chatId/lastseen', async (req, res) => {
    const chatId = parseWithSchema(uuidSchema, req.params.chatId);
    const lastSeen = await chatService.getLastSeen(chatId);
    res.status(200).json({ chatId, lastSeen });
  });

  return router;
}
