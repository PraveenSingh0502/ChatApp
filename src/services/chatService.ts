import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../errors/AppError';
import {
  ChatRecord,
  GetMessagesOptions,
  IFirestoreRepository,
  IRelationalRepository,
  LastSeenRecord,
  MessageRecord,
  UpsertUserInput,
  UserRecord,
} from '../types/chat';

export class ChatService {
  constructor(
    private readonly relationalRepo: IRelationalRepository,
    private readonly firestoreRepo: IFirestoreRepository
  ) {}

  private async requireChat(chatId: string): Promise<ChatRecord> {
    const chat = await this.relationalRepo.getChatById(chatId);
    if (!chat) {
      throw new NotFoundError(`Chat ${chatId} not found`);
    }
    return chat;
  }

  private async requireMembership(chatId: string, userId: string): Promise<ChatRecord> {
    const chat = await this.requireChat(chatId);
    if (!chat.memberIds.includes(userId)) {
      throw new ForbiddenError(
        `User ${userId} is not a member of chat ${chatId}`
      );
    }
    return chat;
  }

  // --- Users ---

  async upsertUser(input: UpsertUserInput): Promise<UserRecord> {
    return this.relationalRepo.upsertUser(input);
  }

  async getUserById(userId: string): Promise<UserRecord> {
    const user = await this.relationalRepo.getUserById(userId);
    if (!user) {
      throw new NotFoundError(`User ${userId} not found`);
    }
    return user;
  }

  async listUsers(): Promise<UserRecord[]> {
    return this.relationalRepo.listUsers();
  }

  // --- Core Chat & Messaging APIs ---

  async createOrGetDirectChat(
    userAId: string,
    userBId: string
  ): Promise<{ chat: ChatRecord; created: boolean }> {
    return this.relationalRepo.createOrGetDirectChat(userAId, userBId);
  }

  async sendMessage(
    chatId: string,
    senderId: string,
    text: string
  ): Promise<MessageRecord> {
    const trimmed = text.trim();
    if (!trimmed) {
      throw new BadRequestError('Message text cannot be empty');
    }

    await this.requireMembership(chatId, senderId);
    const message = await this.firestoreRepo.sendMessage(
      chatId,
      senderId,
      trimmed
    );
    await this.relationalRepo.touchChatUpdatedAt(chatId);
    return message;
  }

  async getMessages(
    chatId: string,
    options: GetMessagesOptions,
    requesterId?: string
  ): Promise<MessageRecord[]> {
    if (requesterId) {
      await this.requireMembership(chatId, requesterId);
    } else {
      await this.requireChat(chatId);
    }

    return this.firestoreRepo.getMessages(chatId, options);
  }

  async markMessageRead(
    chatId: string,
    messageId: string,
    userId: string
  ): Promise<MessageRecord> {
    await this.requireMembership(chatId, userId);
    return this.firestoreRepo.markMessageRead(chatId, messageId, userId);
  }

  async updateLastSeen(
    chatId: string,
    userId: string,
    messageId: string
  ): Promise<LastSeenRecord> {
    await this.requireMembership(chatId, userId);
    return this.firestoreRepo.updateLastSeen(chatId, userId, messageId);
  }

  async getLastSeen(chatId: string): Promise<LastSeenRecord[]> {
    await this.requireChat(chatId);
    return this.firestoreRepo.getLastSeen(chatId);
  }

  async listUserChats(userId: string): Promise<ChatRecord[]> {
    return this.relationalRepo.listUserChats(userId);
  }

  async getChatById(chatId: string): Promise<ChatRecord> {
    return this.requireChat(chatId);
  }

  // --- Bonus: Group Chat Management ---

  async createGroupChat(
    name: string,
    creatorId: string,
    memberIds: string[]
  ): Promise<ChatRecord> {
    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new BadRequestError('Group name cannot be empty');
    }

    const uniqueMembers = Array.from(new Set([creatorId, ...memberIds]));
    if (uniqueMembers.length < 2) {
      throw new BadRequestError(
        'A group chat must have at least 2 unique members'
      );
    }

    return this.relationalRepo.createGroupChat({
      name: trimmedName,
      creatorId,
      memberIds: uniqueMembers,
    });
  }

  async addGroupMembers(
    chatId: string,
    actorId: string,
    memberIds: string[]
  ): Promise<ChatRecord> {
    const chat = await this.requireMembership(chatId, actorId);
    if (chat.type !== 'group') {
      throw new BadRequestError('Cannot add members to a direct 1:1 chat');
    }
    const role = await this.relationalRepo.getMemberRole(chatId, actorId);
    if (role !== 'admin') {
      throw new ForbiddenError('Only group admins can add members');
    }
    return this.relationalRepo.addChatMembers(chatId, memberIds);
  }

  async removeGroupMember(
    chatId: string,
    actorId: string,
    targetUserId: string
  ): Promise<ChatRecord> {
    const chat = await this.requireMembership(chatId, actorId);
    if (chat.type !== 'group') {
      throw new BadRequestError('Cannot remove members from a direct 1:1 chat');
    }

    if (actorId !== targetUserId) {
      const role = await this.relationalRepo.getMemberRole(chatId, actorId);
      if (role !== 'admin') {
        throw new ForbiddenError(
          'Only group admins can remove other members'
        );
      }
    }

    return this.relationalRepo.removeChatMember(chatId, targetUserId);
  }

  async updateGroupName(
    chatId: string,
    actorId: string,
    name: string
  ): Promise<ChatRecord> {
    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new BadRequestError('Group name cannot be empty');
    }

    const chat = await this.requireMembership(chatId, actorId);
    if (chat.type !== 'group') {
      throw new BadRequestError('Cannot rename a direct 1:1 chat');
    }

    const role = await this.relationalRepo.getMemberRole(chatId, actorId);
    if (role !== 'admin') {
      throw new ForbiddenError('Only group admins can rename the group');
    }

    return this.relationalRepo.updateChatName(chatId, trimmedName);
  }

  // --- Bonus: Message Edit / Delete ---

  async editMessage(
    chatId: string,
    messageId: string,
    senderId: string,
    newText: string
  ): Promise<MessageRecord> {
    const trimmed = newText.trim();
    if (!trimmed) {
      throw new BadRequestError('Updated message text cannot be empty');
    }

    await this.requireMembership(chatId, senderId);
    return this.firestoreRepo.editMessage(chatId, messageId, senderId, trimmed);
  }

  async deleteMessage(
    chatId: string,
    messageId: string,
    senderId: string
  ): Promise<MessageRecord> {
    await this.requireMembership(chatId, senderId);
    return this.firestoreRepo.deleteMessage(chatId, messageId, senderId);
  }
}
