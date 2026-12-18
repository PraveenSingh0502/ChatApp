"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createUserRouter = createUserRouter;
const express_1 = require("express");
const zod_1 = require("zod");
const validate_1 = require("../middleware/validate");
const idSchema = zod_1.z.string().trim().min(1).max(128);
const upsertUserBodySchema = zod_1.z.object({
    id: idSchema.optional(),
    username: zod_1.z.string().trim().min(1).max(100),
    displayName: zod_1.z.string().trim().max(150).nullable().optional(),
    email: zod_1.z.string().email().max(255).nullable().optional(),
});
function createUserRouter(chatService) {
    const router = (0, express_1.Router)();
    // Create or update a user in PostgreSQL
    router.post('/', async (req, res) => {
        const input = (0, validate_1.parseWithSchema)(upsertUserBodySchema, req.body);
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
        const userId = (0, validate_1.parseWithSchema)(idSchema, req.params.userId);
        const user = await chatService.getUserById(userId);
        res.status(200).json({ user });
    });
    // 6. List User Chats (GET /user/:userId/chats)
    router.get('/:userId/chats', async (req, res) => {
        const userId = (0, validate_1.parseWithSchema)(idSchema, req.params.userId);
        const chats = await chatService.listUserChats(userId);
        res.status(200).json({
            userId,
            count: chats.length,
            chats,
        });
    });
    return router;
}
//# sourceMappingURL=userRoutes.js.map