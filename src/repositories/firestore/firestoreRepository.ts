import { Firestore, Timestamp } from 'firebase-admin/firestore';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../../errors/AppError';
import {
  GetMessagesOptions,
  IFirestoreRepository,
  LastSeenRecord,
  MessageRecord,
} from '../../types/chat';

interface FirestoreMessageDoc {
  id: string;
  chatId: string;
  senderId: string;
  text: string;
  createdAt: Timestamp;
  updatedAt: Timestamp | null;
  editedAt: Timestamp | null;
  deletedAt: Timestamp | null;
  isDeleted: boolean;
  readBy: Record<string, Timestamp>;
}

interface FirestoreLastSeenDoc {
  chatId: string;
  userId: string;
  messageId: string;
  seenAt: Timestamp;
}

export class FirestoreRepository implements IFirestoreRepository {
  constructor(private readonly db: Firestore) {}

  private messagesCollection(chatId: string) {
    return this.db.collection('chats').doc(chatId).collection('messages');
  }

  private lastSeenCollection(chatId: string) {
    return this.db.collection('chats').doc(chatId).collection('lastSeen');
  }

  private mapMessage(docId: string, data: FirestoreMessageDoc): MessageRecord {
    const readBy: Record<string, string> = {};
    for (const [uid, ts] of Object.entries(data.readBy ?? {})) {
      readBy[uid] = ts.toDate().toISOString();
    }

    return {
      id: data.id || docId,
      chatId: data.chatId,
      senderId: data.senderId,
      text: data.text,
      createdAt: data.createdAt.toDate().toISOString(),
      updatedAt: data.updatedAt ? data.updatedAt.toDate().toISOString() : null,
      editedAt: data.editedAt ? data.editedAt.toDate().toISOString() : null,
      deletedAt: data.deletedAt ? data.deletedAt.toDate().toISOString() : null,
      isDeleted: Boolean(data.isDeleted),
      readBy,
    };
  }

  private mapLastSeen(data: FirestoreLastSeenDoc): LastSeenRecord {
    return {
      chatId: data.chatId,
      userId: data.userId,
      messageId: data.messageId,
      seenAt: data.seenAt.toDate().toISOString(),
    };
  }

  async sendMessage(
    chatId: string,
    senderId: string,
    text: string
  ): Promise<MessageRecord> {
    const docRef = this.messagesCollection(chatId).doc();
    const now = Timestamp.now();

    const docData: FirestoreMessageDoc = {
      id: docRef.id,
      chatId,
      senderId,
      text,
      createdAt: now,
      updatedAt: null,
      editedAt: null,
      deletedAt: null,
      isDeleted: false,
      readBy: {
        [senderId]: now,
      },
    };

    await docRef.set(docData);
    return this.mapMessage(docRef.id, docData);
  }

  async getMessages(
    chatId: string,
    options: GetMessagesOptions
  ): Promise<MessageRecord[]> {
    let query = this.messagesCollection(chatId)
      .orderBy('createdAt', 'desc')
      .limit(options.limit);

    if (options.before) {
      const beforeDate = new Date(options.before);
      if (Number.isNaN(beforeDate.getTime())) {
        throw new BadRequestError('Invalid "before" timestamp cursor');
      }
      query = this.messagesCollection(chatId)
        .where('createdAt', '<', Timestamp.fromDate(beforeDate))
        .orderBy('createdAt', 'desc')
        .limit(options.limit);
    }

    const snapshot = await query.get();
    const messages = snapshot.docs.map((doc) =>
      this.mapMessage(doc.id, doc.data() as FirestoreMessageDoc)
    );

    if (options.order === 'asc') {
      messages.reverse();
    }

    return messages;
  }

  async getMessageById(
    chatId: string,
    messageId: string
  ): Promise<MessageRecord | null> {
    const snap = await this.messagesCollection(chatId).doc(messageId).get();
    if (!snap.exists) {
      return null;
    }
    return this.mapMessage(snap.id, snap.data() as FirestoreMessageDoc);
  }

  async markMessageRead(
    chatId: string,
    messageId: string,
    userId: string
  ): Promise<MessageRecord> {
    const msgRef = this.messagesCollection(chatId).doc(messageId);

    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(msgRef);
      if (!snap.exists) {
        throw new NotFoundError(
          `Message ${messageId} not found in chat ${chatId}`
        );
      }

      const data = snap.data() as FirestoreMessageDoc;
      const existingReadBy = { ...(data.readBy ?? {}) };

      if (!existingReadBy[userId]) {
        existingReadBy[userId] = Timestamp.now();
        tx.update(msgRef, { readBy: existingReadBy });
      }

      return this.mapMessage(snap.id, {
        ...data,
        readBy: existingReadBy,
      });
    });
  }

  async updateLastSeen(
    chatId: string,
    userId: string,
    messageId: string
  ): Promise<LastSeenRecord> {
    const msgSnap = await this.messagesCollection(chatId).doc(messageId).get();
    if (!msgSnap.exists) {
      throw new NotFoundError(
        `Message ${messageId} not found in chat ${chatId}`
      );
    }

    const now = Timestamp.now();
    const lastSeenRef = this.lastSeenCollection(chatId).doc(userId);
    const payload: FirestoreLastSeenDoc = {
      chatId,
      userId,
      messageId,
      seenAt: now,
    };

    await lastSeenRef.set(payload, { merge: true });
    return this.mapLastSeen(payload);
  }

  async getLastSeen(chatId: string): Promise<LastSeenRecord[]> {
    const snapshot = await this.lastSeenCollection(chatId).get();
    return snapshot.docs.map((doc) =>
      this.mapLastSeen(doc.data() as FirestoreLastSeenDoc)
    );
  }

  async editMessage(
    chatId: string,
    messageId: string,
    senderId: string,
    newText: string
  ): Promise<MessageRecord> {
    const msgRef = this.messagesCollection(chatId).doc(messageId);

    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(msgRef);
      if (!snap.exists) {
        throw new NotFoundError(
          `Message ${messageId} not found in chat ${chatId}`
        );
      }

      const data = snap.data() as FirestoreMessageDoc;
      if (data.senderId !== senderId) {
        throw new ForbiddenError('Only the sender can edit this message');
      }
      if (data.isDeleted) {
        throw new BadRequestError('Cannot edit a deleted message');
      }

      const now = Timestamp.now();
      const updated: FirestoreMessageDoc = {
        ...data,
        text: newText,
        editedAt: now,
        updatedAt: now,
      };

      tx.update(msgRef, {
        text: newText,
        editedAt: now,
        updatedAt: now,
      });

      return this.mapMessage(snap.id, updated);
    });
  }

  async deleteMessage(
    chatId: string,
    messageId: string,
    senderId: string
  ): Promise<MessageRecord> {
    const msgRef = this.messagesCollection(chatId).doc(messageId);

    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(msgRef);
      if (!snap.exists) {
        throw new NotFoundError(
          `Message ${messageId} not found in chat ${chatId}`
        );
      }

      const data = snap.data() as FirestoreMessageDoc;
      if (data.senderId !== senderId) {
        throw new ForbiddenError('Only the sender can delete this message');
      }

      if (data.isDeleted) {
        return this.mapMessage(snap.id, data);
      }

      const now = Timestamp.now();
      const deletedText = '[Message deleted]';
      const updated: FirestoreMessageDoc = {
        ...data,
        text: deletedText,
        isDeleted: true,
        deletedAt: now,
        updatedAt: now,
      };

      tx.update(msgRef, {
        text: deletedText,
        isDeleted: true,
        deletedAt: now,
        updatedAt: now,
      });

      return this.mapMessage(snap.id, updated);
    });
  }
}
