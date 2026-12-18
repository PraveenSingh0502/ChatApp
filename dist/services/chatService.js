"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChatService = void 0;
const AppError_1 = require("../errors/AppError");
class ChatService {
    relationalRepo;
    firestoreRepo;
    constructor(relationalRepo, firestoreRepo) {
        this.relationalRepo = relationalRepo;
        this.firestoreRepo = firestoreRepo;
    }
    async requireChat(chatId) {
        const chat = await this.relationalRepo.getChatById(chatId);
        if (!chat) {
            throw new AppError_1.NotFoundError(`Chat ${chatId} not found`);
        }
        return chat;
    }
    async requireMembership(chatId, userId) {
        const chat = await this.requireChat(chatId);
        if (!chat.memberIds.includes(userId)) {
            throw new AppError_1.ForbiddenError(`User ${userId} is not a member of chat ${chatId}`);
        }
        return chat;
    }
    // --- Users ---
    async upsertUser(input) {
        return this.relationalRepo.upsertUser(input);
    }
    async getUserById(userId) {
        const user = await this.relationalRepo.getUserById(userId);
        if (!user) {
            throw new AppError_1.NotFoundError(`User ${userId} not found`);
        }
        return user;
    }
    async listUsers() {
        return this.relationalRepo.listUsers();
    }
    // --- Core Chat & Messaging APIs ---
    async createOrGetDirectChat(userAId, userBId) {
        return this.relationalRepo.createOrGetDirectChat(userAId, userBId);
    }
    async sendMessage(chatId, senderId, text) {
        const trimmed = text.trim();
        if (!trimmed) {
            throw new AppError_1.BadRequestError('Message text cannot be empty');
        }
        await this.requireMembership(chatId, senderId);
        const message = await this.firestoreRepo.sendMessage(chatId, senderId, trimmed);
        await this.relationalRepo.touchChatUpdatedAt(chatId);
        return message;
    }
    async getMessages(chatId, options, requesterId) {
        if (requesterId) {
            await this.requireMembership(chatId, requesterId);
        }
        else {
            await this.requireChat(chatId);
        }
        return this.firestoreRepo.getMessages(chatId, options);
    }
    async markMessageRead(chatId, messageId, userId) {
        await this.requireMembership(chatId, userId);
        return this.firestoreRepo.markMessageRead(chatId, messageId, userId);
    }
    async updateLastSeen(chatId, userId, messageId) {
        await this.requireMembership(chatId, userId);
        return this.firestoreRepo.updateLastSeen(chatId, userId, messageId);
    }
    async getLastSeen(chatId) {
        await this.requireChat(chatId);
        return this.firestoreRepo.getLastSeen(chatId);
    }
    async listUserChats(userId) {
        return this.relationalRepo.listUserChats(userId);
    }
    async getChatById(chatId) {
        return this.requireChat(chatId);
    }
    // --- Bonus: Group Chat Management ---
    async createGroupChat(name, creatorId, memberIds) {
        const trimmedName = name.trim();
        if (!trimmedName) {
            throw new AppError_1.BadRequestError('Group name cannot be empty');
        }
        const uniqueMembers = Array.from(new Set([creatorId, ...memberIds]));
        if (uniqueMembers.length < 2) {
            throw new AppError_1.BadRequestError('A group chat must have at least 2 unique members');
        }
        return this.relationalRepo.createGroupChat({
            name: trimmedName,
            creatorId,
            memberIds: uniqueMembers,
        });
    }
    async addGroupMembers(chatId, actorId, memberIds) {
        const chat = await this.requireMembership(chatId, actorId);
        if (chat.type !== 'group') {
            throw new AppError_1.BadRequestError('Cannot add members to a direct 1:1 chat');
        }
        const role = await this.relationalRepo.getMemberRole(chatId, actorId);
        if (role !== 'admin') {
            throw new AppError_1.ForbiddenError('Only group admins can add members');
        }
        return this.relationalRepo.addChatMembers(chatId, memberIds);
    }
    async removeGroupMember(chatId, actorId, targetUserId) {
        const chat = await this.requireMembership(chatId, actorId);
        if (chat.type !== 'group') {
            throw new AppError_1.BadRequestError('Cannot remove members from a direct 1:1 chat');
        }
        if (actorId !== targetUserId) {
            const role = await this.relationalRepo.getMemberRole(chatId, actorId);
            if (role !== 'admin') {
                throw new AppError_1.ForbiddenError('Only group admins can remove other members');
            }
        }
        return this.relationalRepo.removeChatMember(chatId, targetUserId);
    }
    async updateGroupName(chatId, actorId, name) {
        const trimmedName = name.trim();
        if (!trimmedName) {
            throw new AppError_1.BadRequestError('Group name cannot be empty');
        }
        const chat = await this.requireMembership(chatId, actorId);
        if (chat.type !== 'group') {
            throw new AppError_1.BadRequestError('Cannot rename a direct 1:1 chat');
        }
        const role = await this.relationalRepo.getMemberRole(chatId, actorId);
        if (role !== 'admin') {
            throw new AppError_1.ForbiddenError('Only group admins can rename the group');
        }
        return this.relationalRepo.updateChatName(chatId, trimmedName);
    }
    // --- Bonus: Message Edit / Delete ---
    async editMessage(chatId, messageId, senderId, newText) {
        const trimmed = newText.trim();
        if (!trimmed) {
            throw new AppError_1.BadRequestError('Updated message text cannot be empty');
        }
        await this.requireMembership(chatId, senderId);
        return this.firestoreRepo.editMessage(chatId, messageId, senderId, trimmed);
    }
    async deleteMessage(chatId, messageId, senderId) {
        await this.requireMembership(chatId, senderId);
        return this.firestoreRepo.deleteMessage(chatId, messageId, senderId);
    }
}
exports.ChatService = ChatService;
//# sourceMappingURL=chatService.js.map