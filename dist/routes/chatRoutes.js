"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createChatRouter = createChatRouter;
const express_1 = require("express");
const zod_1 = require("zod");
const validate_1 = require("../middleware/validate");
const idSchema = zod_1.z.string().trim().min(1).max(128);
const uuidSchema = zod_1.z.string().uuid('Invalid chatId UUID format');
const createChatBodySchema = zod_1.z.object({
    userAId: idSchema,
    userBId: idSchema,
});
const sendMessageBodySchema = zod_1.z.object({
    senderId: idSchema,
    text: zod_1.z.string().trim().min(1, 'Message text is required').max(10000),
});
const getMessagesQuerySchema = zod_1.z.object({
    limit: zod_1.z.coerce.number().int().min(1).max(200).default(50),
    order: zod_1.z.enum(['asc', 'desc']).default('asc'),
    before: zod_1.z.string().optional(),
    userId: idSchema.optional(),
});
const markReadBodySchema = zod_1.z.object({
    userId: idSchema,
});
const updateLastSeenBodySchema = zod_1.z.object({
    userId: idSchema,
    messageId: zod_1.z.string().trim().min(1).max(128),
});
const createGroupBodySchema = zod_1.z.object({
    name: zod_1.z.string().trim().min(1).max(150),
    creatorId: idSchema,
    memberIds: zod_1.z.array(idSchema).min(1),
});
const addMembersBodySchema = zod_1.z.object({
    actorId: idSchema,
    memberIds: zod_1.z.array(idSchema).min(1),
});
const removeMemberInputSchema = zod_1.z.object({
    actorId: idSchema.optional(),
});
const renameGroupBodySchema = zod_1.z.object({
    actorId: idSchema,
    name: zod_1.z.string().trim().min(1).max(150),
});
const editMessageBodySchema = zod_1.z.object({
    senderId: idSchema,
    text: zod_1.z.string().trim().min(1).max(10000),
});
const deleteMessageInputSchema = zod_1.z.object({
    senderId: idSchema,
});
function createChatRouter(chatService) {
    const router = (0, express_1.Router)();
    // 1. Create or Get 1:1 Chat
    router.post('/create', async (req, res) => {
        const { userAId, userBId } = (0, validate_1.parseWithSchema)(createChatBodySchema, req.body);
        const { chat, created } = await chatService.createOrGetDirectChat(userAId, userBId);
        res.status(created ? 201 : 200).json({
            chatId: chat.id,
            created,
            chat,
        });
    });
    // Bonus: Create Group Chat
    router.post('/group', async (req, res) => {
        const { name, creatorId, memberIds } = (0, validate_1.parseWithSchema)(createGroupBodySchema, req.body);
        const chat = await chatService.createGroupChat(name, creatorId, memberIds);
        res.status(201).json({
            chatId: chat.id,
            chat,
        });
    });
    // Bonus: Get Chat Details
    router.get('/:chatId', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const chat = await chatService.getChatById(chatId);
        res.status(200).json({ chat });
    });
    // Bonus: Rename Group Chat
    router.patch('/:chatId', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const { actorId, name } = (0, validate_1.parseWithSchema)(renameGroupBodySchema, req.body);
        const chat = await chatService.updateGroupName(chatId, actorId, name);
        res.status(200).json({ chat });
    });
    // Bonus: Add Members to Group Chat
    router.post('/:chatId/members', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const { actorId, memberIds } = (0, validate_1.parseWithSchema)(addMembersBodySchema, req.body);
        const chat = await chatService.addGroupMembers(chatId, actorId, memberIds);
        res.status(200).json({ chat });
    });
    // Bonus: Remove or Leave Member from Group Chat
    router.delete('/:chatId/members/:userId', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const targetUserId = (0, validate_1.parseWithSchema)(idSchema, req.params.userId);
        const bodyOrQuery = (0, validate_1.parseWithSchema)(removeMemberInputSchema, {
            actorId: req.body?.actorId ??
                req.query.actorId,
        });
        const actorId = bodyOrQuery.actorId ?? targetUserId;
        const chat = await chatService.removeGroupMember(chatId, actorId, targetUserId);
        res.status(200).json({ chat });
    });
    // 2. Send Message
    router.post('/:chatId/message/send', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const { senderId, text } = (0, validate_1.parseWithSchema)(sendMessageBodySchema, req.body);
        const message = await chatService.sendMessage(chatId, senderId, text);
        res.status(201).json({
            messageId: message.id,
            message,
        });
    });
    // 3. Get Messages (ordered by timestamp)
    router.get('/:chatId/messages', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const query = (0, validate_1.parseWithSchema)(getMessagesQuerySchema, req.query);
        const messages = await chatService.getMessages(chatId, {
            limit: query.limit,
            order: query.order,
            before: query.before,
        }, query.userId);
        res.status(200).json({
            chatId,
            count: messages.length,
            messages,
        });
    });
    // 4. Mark Message Read
    router.post('/:chatId/message/:messageId/read', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const messageId = (0, validate_1.parseWithSchema)(idSchema, req.params.messageId);
        const { userId } = (0, validate_1.parseWithSchema)(markReadBodySchema, req.body);
        const message = await chatService.markMessageRead(chatId, messageId, userId);
        res.status(200).json({ message });
    });
    // Bonus: Edit Message
    router.patch('/:chatId/message/:messageId', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const messageId = (0, validate_1.parseWithSchema)(idSchema, req.params.messageId);
        const { senderId, text } = (0, validate_1.parseWithSchema)(editMessageBodySchema, req.body);
        const message = await chatService.editMessage(chatId, messageId, senderId, text);
        res.status(200).json({ message });
    });
    // Bonus: Delete Message
    router.delete('/:chatId/message/:messageId', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const messageId = (0, validate_1.parseWithSchema)(idSchema, req.params.messageId);
        const { senderId } = (0, validate_1.parseWithSchema)(deleteMessageInputSchema, {
            senderId: req.body?.senderId ??
                req.query.senderId,
        });
        const message = await chatService.deleteMessage(chatId, messageId, senderId);
        res.status(200).json({ message });
    });
    // 5. Update Last Seen Message
    router.post('/:chatId/lastseen', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const { userId, messageId } = (0, validate_1.parseWithSchema)(updateLastSeenBodySchema, req.body);
        const lastSeen = await chatService.updateLastSeen(chatId, userId, messageId);
        res.status(200).json({ lastSeen });
    });
    // Helper: Get Last Seen states for a chat
    router.get('/:chatId/lastseen', async (req, res) => {
        const chatId = (0, validate_1.parseWithSchema)(uuidSchema, req.params.chatId);
        const lastSeen = await chatService.getLastSeen(chatId);
        res.status(200).json({ chatId, lastSeen });
    });
    return router;
}
//# sourceMappingURL=chatRoutes.js.map