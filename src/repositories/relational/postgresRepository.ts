import { randomUUID } from 'node:crypto';
import { Pool, PoolClient } from 'pg';
import { BadRequestError, NotFoundError } from '../../errors/AppError';
import {
  ChatMemberRecord,
  ChatMemberRole,
  ChatRecord,
  ChatType,
  CreateGroupChatInput,
  IRelationalRepository,
  UpsertUserInput,
  UserRecord,
} from '../../types/chat';

interface UserRow {
  id: string;
  username: string;
  display_name: string | null;
  email: string | null;
  created_at: Date;
  updated_at: Date;
}

interface MemberJson {
  userId: string;
  role: ChatMemberRole;
  joinedAt: string;
}

interface ChatAggregateRow {
  id: string;
  type: ChatType;
  name: string | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
  members: MemberJson[] | null;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export class PostgresRepository implements IRelationalRepository {
  constructor(
    private readonly pool: Pool,
    private readonly autoCreateUsers: boolean = true
  ) {}

  private mapUser(row: UserRow): UserRecord {
    return {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      email: row.email,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }

  private mapChat(row: ChatAggregateRow): ChatRecord {
    const members: ChatMemberRecord[] = (row.members ?? []).map((m) => ({
      userId: m.userId,
      role: m.role,
      joinedAt: new Date(m.joinedAt).toISOString(),
    }));

    return {
      id: row.id,
      type: row.type,
      name: row.name,
      createdBy: row.created_by,
      memberIds: members.map((m) => m.userId),
      members,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }

  private buildDirectKey(userAId: string, userBId: string): string {
    return [userAId, userBId]
      .map((id) => encodeURIComponent(id))
      .sort()
      .join(':');
  }

  private async ensureUsersExistWithClient(
    client: PoolClient,
    userIds: string[]
  ): Promise<void> {
    const uniqueIds = Array.from(new Set(userIds));
    if (uniqueIds.length === 0) {
      return;
    }

    if (this.autoCreateUsers) {
      await client.query(
        `
        INSERT INTO users (id, username)
        SELECT id, id FROM UNNEST($1::text[]) AS t(id)
        ON CONFLICT (id) DO NOTHING
        `,
        [uniqueIds]
      );
      return;
    }

    const res = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE id = ANY($1::text[])`,
      [uniqueIds]
    );
    const found = new Set(res.rows.map((r) => r.id));
    const missing = uniqueIds.filter((id) => !found.has(id));
    if (missing.length > 0) {
      throw new NotFoundError(`User(s) not found: ${missing.join(', ')}`);
    }
  }

  private async fetchChatByIdWithClient(
    client: Pool | PoolClient,
    chatId: string
  ): Promise<ChatRecord | null> {
    if (!UUID_REGEX.test(chatId)) {
      return null;
    }

    const res = await client.query<ChatAggregateRow>(
      `
      SELECT
        c.id,
        c.type,
        c.name,
        c.created_by,
        c.created_at,
        c.updated_at,
        COALESCE(
          json_agg(
            json_build_object(
              'userId', cm.user_id,
              'role', cm.role,
              'joinedAt', cm.joined_at
            )
            ORDER BY cm.joined_at ASC, cm.user_id ASC
          ) FILTER (WHERE cm.user_id IS NOT NULL),
          '[]'::json
        ) AS members
      FROM chats c
      LEFT JOIN chat_members cm ON cm.chat_id = c.id
      WHERE c.id = $1
      GROUP BY c.id
      `,
      [chatId]
    );

    const row = res.rows[0];
    return row ? this.mapChat(row) : null;
  }

  async upsertUser(input: UpsertUserInput): Promise<UserRecord> {
    const id = input.id?.trim() || randomUUID();
    const res = await this.pool.query<UserRow>(
      `
      INSERT INTO users (id, username, display_name, email)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (id) DO UPDATE SET
        username = EXCLUDED.username,
        display_name = COALESCE(EXCLUDED.display_name, users.display_name),
        email = COALESCE(EXCLUDED.email, users.email),
        updated_at = NOW()
      RETURNING *
      `,
      [id, input.username, input.displayName ?? null, input.email ?? null]
    );

    const row = res.rows[0];
    if (!row) {
      throw new Error('Failed to upsert user');
    }
    return this.mapUser(row);
  }

  async getUserById(userId: string): Promise<UserRecord | null> {
    const res = await this.pool.query<UserRow>(
      `SELECT * FROM users WHERE id = $1`,
      [userId]
    );
    const row = res.rows[0];
    return row ? this.mapUser(row) : null;
  }

  async listUsers(): Promise<UserRecord[]> {
    const res = await this.pool.query<UserRow>(
      `SELECT * FROM users ORDER BY created_at DESC`
    );
    return res.rows.map((r) => this.mapUser(r));
  }

  async ensureUsersExist(userIds: string[]): Promise<void> {
    const client = await this.pool.connect();
    try {
      await this.ensureUsersExistWithClient(client, userIds);
    } finally {
      client.release();
    }
  }

  async createOrGetDirectChat(
    userAId: string,
    userBId: string
  ): Promise<{ chat: ChatRecord; created: boolean }> {
    if (userAId === userBId) {
      throw new BadRequestError('userAId and userBId must be different');
    }

    const directKey = this.buildDirectKey(userAId, userBId);
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      await this.ensureUsersExistWithClient(client, [userAId, userBId]);

      const existingRes = await client.query<{ id: string }>(
        `SELECT id FROM chats WHERE direct_key = $1`,
        [directKey]
      );

      if (existingRes.rows[0]) {
        const existingChat = await this.fetchChatByIdWithClient(
          client,
          existingRes.rows[0].id
        );
        await client.query('COMMIT');
        if (!existingChat) {
          throw new Error('Failed to load existing direct chat');
        }
        return { chat: existingChat, created: false };
      }

      const newChatId = randomUUID();
      const insertChatRes = await client.query<{ id: string }>(
        `
        INSERT INTO chats (id, type, direct_key, created_by)
        VALUES ($1, 'direct', $2, $3)
        ON CONFLICT (direct_key) DO NOTHING
        RETURNING id
        `,
        [newChatId, directKey, userAId]
      );

      let chatId = insertChatRes.rows[0]?.id;
      let created = Boolean(chatId);

      if (!chatId) {
        const fallbackRes = await client.query<{ id: string }>(
          `SELECT id FROM chats WHERE direct_key = $1`,
          [directKey]
        );
        chatId = fallbackRes.rows[0]?.id;
        created = false;
      } else {
        await client.query(
          `
          INSERT INTO chat_members (chat_id, user_id, role)
          VALUES ($1, $2, 'member'), ($1, $3, 'member')
          ON CONFLICT (chat_id, user_id) DO NOTHING
          `,
          [chatId, userAId, userBId]
        );
      }

      if (!chatId) {
        throw new Error('Failed to create or retrieve direct chat');
      }

      const chat = await this.fetchChatByIdWithClient(client, chatId);
      await client.query('COMMIT');

      if (!chat) {
        throw new Error('Failed to fetch created direct chat');
      }

      return { chat, created };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createGroupChat(input: CreateGroupChatInput): Promise<ChatRecord> {
    const uniqueMembers = Array.from(
      new Set([input.creatorId, ...input.memberIds])
    );

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await this.ensureUsersExistWithClient(client, uniqueMembers);

      const chatId = randomUUID();
      await client.query(
        `
        INSERT INTO chats (id, type, direct_key, name, created_by)
        VALUES ($1, 'group', NULL, $2, $3)
        `,
        [chatId, input.name, input.creatorId]
      );

      for (const memberId of uniqueMembers) {
        const role: ChatMemberRole =
          memberId === input.creatorId ? 'admin' : 'member';
        await client.query(
          `
          INSERT INTO chat_members (chat_id, user_id, role)
          VALUES ($1, $2, $3)
          ON CONFLICT (chat_id, user_id) DO NOTHING
          `,
          [chatId, memberId, role]
        );
      }

      const chat = await this.fetchChatByIdWithClient(client, chatId);
      await client.query('COMMIT');

      if (!chat) {
        throw new Error('Failed to load created group chat');
      }
      return chat;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async getChatById(chatId: string): Promise<ChatRecord | null> {
    return this.fetchChatByIdWithClient(this.pool, chatId);
  }

  async listUserChats(userId: string): Promise<ChatRecord[]> {
    const res = await this.pool.query<ChatAggregateRow>(
      `
      SELECT
        c.id,
        c.type,
        c.name,
        c.created_by,
        c.created_at,
        c.updated_at,
        json_agg(
          json_build_object(
            'userId', cm_all.user_id,
            'role', cm_all.role,
            'joinedAt', cm_all.joined_at
          )
          ORDER BY cm_all.joined_at ASC, cm_all.user_id ASC
        ) AS members
      FROM chats c
      INNER JOIN chat_members cm_self
        ON cm_self.chat_id = c.id AND cm_self.user_id = $1
      INNER JOIN chat_members cm_all
        ON cm_all.chat_id = c.id
      GROUP BY c.id
      ORDER BY c.updated_at DESC
      `,
      [userId]
    );

    return res.rows.map((row) => this.mapChat(row));
  }

  async isChatMember(chatId: string, userId: string): Promise<boolean> {
    if (!UUID_REGEX.test(chatId)) {
      return false;
    }

    const res = await this.pool.query<{ exists: boolean }>(
      `
      SELECT EXISTS(
        SELECT 1 FROM chat_members WHERE chat_id = $1 AND user_id = $2
      ) AS exists
      `,
      [chatId, userId]
    );
    return res.rows[0]?.exists ?? false;
  }

  async getMemberRole(
    chatId: string,
    userId: string
  ): Promise<ChatMemberRole | null> {
    if (!UUID_REGEX.test(chatId)) {
      return null;
    }

    const res = await this.pool.query<{ role: ChatMemberRole }>(
      `SELECT role FROM chat_members WHERE chat_id = $1 AND user_id = $2`,
      [chatId, userId]
    );
    return res.rows[0]?.role ?? null;
  }

  async addChatMembers(chatId: string, userIds: string[]): Promise<ChatRecord> {
    const uniqueIds = Array.from(new Set(userIds));
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      await this.ensureUsersExistWithClient(client, uniqueIds);

      for (const userId of uniqueIds) {
        await client.query(
          `
          INSERT INTO chat_members (chat_id, user_id, role)
          VALUES ($1, $2, 'member')
          ON CONFLICT (chat_id, user_id) DO NOTHING
          `,
          [chatId, userId]
        );
      }

      await client.query(
        `UPDATE chats SET updated_at = NOW() WHERE id = $1`,
        [chatId]
      );

      const updated = await this.fetchChatByIdWithClient(client, chatId);
      await client.query('COMMIT');
      if (!updated) {
        throw new NotFoundError(`Chat ${chatId} not found`);
      }
      return updated;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async removeChatMember(chatId: string, userId: string): Promise<ChatRecord> {
    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');
      const deleteRes = await client.query(
        `DELETE FROM chat_members WHERE chat_id = $1 AND user_id = $2`,
        [chatId, userId]
      );

      if ((deleteRes.rowCount ?? 0) === 0) {
        throw new NotFoundError(
          `User ${userId} is not a member of chat ${chatId}`
        );
      }

      await client.query(
        `UPDATE chats SET updated_at = NOW() WHERE id = $1`,
        [chatId]
      );

      const updated = await this.fetchChatByIdWithClient(client, chatId);
      await client.query('COMMIT');
      if (!updated) {
        throw new NotFoundError(`Chat ${chatId} not found`);
      }
      return updated;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateChatName(chatId: string, name: string): Promise<ChatRecord> {
    if (!UUID_REGEX.test(chatId)) {
      throw new NotFoundError(`Chat ${chatId} not found`);
    }

    const res = await this.pool.query(
      `UPDATE chats SET name = $2, updated_at = NOW() WHERE id = $1`,
      [chatId, name]
    );

    if ((res.rowCount ?? 0) === 0) {
      throw new NotFoundError(`Chat ${chatId} not found`);
    }

    const chat = await this.getChatById(chatId);
    if (!chat) {
      throw new NotFoundError(`Chat ${chatId} not found`);
    }
    return chat;
  }

  async touchChatUpdatedAt(chatId: string): Promise<void> {
    if (!UUID_REGEX.test(chatId)) {
      return;
    }
    await this.pool.query(
      `UPDATE chats SET updated_at = NOW() WHERE id = $1`,
      [chatId]
    );
  }
}
