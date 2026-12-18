export type ChatType = 'direct' | 'group';
export type ChatMemberRole = 'admin' | 'member';
export type MessageOrder = 'asc' | 'desc';

export interface UserRecord {
  id: string;
  username: string;
  displayName: string | null;
  email: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpsertUserInput {
  id?: string;
  username: string;
  displayName?: string | null;
  email?: string | null;
}

export interface ChatMemberRecord {
  userId: string;
  role: ChatMemberRole;
  joinedAt: string;
}

export interface ChatRecord {
  id: string;
  type: ChatType;
  name: string | null;
  createdBy: string | null;
  memberIds: string[];
  members: ChatMemberRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateGroupChatInput {
  name: string;
  creatorId: string;
  memberIds: string[];
}

export interface MessageRecord {
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  createdAt: string;
  updatedAt: string | null;
  editedAt: string | null;
  deletedAt: string | null;
  isDeleted: boolean;
  readBy: Record<string, string>;
}

export interface LastSeenRecord {
  chatId: string;
  userId: string;
  messageId: string;
  seenAt: string;
}

export interface GetMessagesOptions {
  limit: number;
  order: MessageOrder;
  before?: string;
}

export interface IRelationalRepository {
  upsertUser(input: UpsertUserInput): Promise<UserRecord>;
  getUserById(userId: string): Promise<UserRecord | null>;
  listUsers(): Promise<UserRecord[]>;
  ensureUsersExist(userIds: string[]): Promise<void>;

  createOrGetDirectChat(
    userAId: string,
    userBId: string
  ): Promise<{ chat: ChatRecord; created: boolean }>;

  createGroupChat(input: CreateGroupChatInput): Promise<ChatRecord>;
  getChatById(chatId: string): Promise<ChatRecord | null>;
  listUserChats(userId: string): Promise<ChatRecord[]>;
  isChatMember(chatId: string, userId: string): Promise<boolean>;
  getMemberRole(chatId: string, userId: string): Promise<ChatMemberRole | null>;
  addChatMembers(chatId: string, userIds: string[]): Promise<ChatRecord>;
  removeChatMember(chatId: string, userId: string): Promise<ChatRecord>;
  updateChatName(chatId: string, name: string): Promise<ChatRecord>;
  touchChatUpdatedAt(chatId: string): Promise<void>;
}

export interface IFirestoreRepository {
  sendMessage(chatId: string, senderId: string, text: string): Promise<MessageRecord>;
  getMessages(chatId: string, options: GetMessagesOptions): Promise<MessageRecord[]>;
  getMessageById(chatId: string, messageId: string): Promise<MessageRecord | null>;
  markMessageRead(
    chatId: string,
    messageId: string,
    userId: string
  ): Promise<MessageRecord>;
  updateLastSeen(
    chatId: string,
    userId: string,
    messageId: string
  ): Promise<LastSeenRecord>;
  getLastSeen(chatId: string): Promise<LastSeenRecord[]>;
  editMessage(
    chatId: string,
    messageId: string,
    senderId: string,
    newText: string
  ): Promise<MessageRecord>;
  deleteMessage(
    chatId: string,
    messageId: string,
    senderId: string
  ): Promise<MessageRecord>;
}
