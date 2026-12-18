"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FirestoreRepository = void 0;
const firestore_1 = require("firebase-admin/firestore");
const AppError_1 = require("../../errors/AppError");
class FirestoreRepository {
    db;
    constructor(db) {
        this.db = db;
    }
    messagesCollection(chatId) {
        return this.db.collection('chats').doc(chatId).collection('messages');
    }
    lastSeenCollection(chatId) {
        return this.db.collection('chats').doc(chatId).collection('lastSeen');
    }
    mapMessage(docId, data) {
        const readBy = {};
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
    mapLastSeen(data) {
        return {
            chatId: data.chatId,
            userId: data.userId,
            messageId: data.messageId,
            seenAt: data.seenAt.toDate().toISOString(),
        };
    }
    async sendMessage(chatId, senderId, text) {
        const docRef = this.messagesCollection(chatId).doc();
        const now = firestore_1.Timestamp.now();
        const docData = {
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
    async getMessages(chatId, options) {
        let query = this.messagesCollection(chatId)
            .orderBy('createdAt', 'desc')
            .limit(options.limit);
        if (options.before) {
            const beforeDate = new Date(options.before);
            if (Number.isNaN(beforeDate.getTime())) {
                throw new AppError_1.BadRequestError('Invalid "before" timestamp cursor');
            }
            query = this.messagesCollection(chatId)
                .where('createdAt', '<', firestore_1.Timestamp.fromDate(beforeDate))
                .orderBy('createdAt', 'desc')
                .limit(options.limit);
        }
        const snapshot = await query.get();
        const messages = snapshot.docs.map((doc) => this.mapMessage(doc.id, doc.data()));
        if (options.order === 'asc') {
            messages.reverse();
        }
        return messages;
    }
    async getMessageById(chatId, messageId) {
        const snap = await this.messagesCollection(chatId).doc(messageId).get();
        if (!snap.exists) {
            return null;
        }
        return this.mapMessage(snap.id, snap.data());
    }
    async markMessageRead(chatId, messageId, userId) {
        const msgRef = this.messagesCollection(chatId).doc(messageId);
        return this.db.runTransaction(async (tx) => {
            const snap = await tx.get(msgRef);
            if (!snap.exists) {
                throw new AppError_1.NotFoundError(`Message ${messageId} not found in chat ${chatId}`);
            }
            const data = snap.data();
            const existingReadBy = { ...(data.readBy ?? {}) };
            if (!existingReadBy[userId]) {
                existingReadBy[userId] = firestore_1.Timestamp.now();
                tx.update(msgRef, { readBy: existingReadBy });
            }
            return this.mapMessage(snap.id, {
                ...data,
                readBy: existingReadBy,
            });
        });
    }
    async updateLastSeen(chatId, userId, messageId) {
        const msgSnap = await this.messagesCollection(chatId).doc(messageId).get();
        if (!msgSnap.exists) {
            throw new AppError_1.NotFoundError(`Message ${messageId} not found in chat ${chatId}`);
        }
        const now = firestore_1.Timestamp.now();
        const lastSeenRef = this.lastSeenCollection(chatId).doc(userId);
        const payload = {
            chatId,
            userId,
            messageId,
            seenAt: now,
        };
        await lastSeenRef.set(payload, { merge: true });
        return this.mapLastSeen(payload);
    }
    async getLastSeen(chatId) {
        const snapshot = await this.lastSeenCollection(chatId).get();
        return snapshot.docs.map((doc) => this.mapLastSeen(doc.data()));
    }
    async editMessage(chatId, messageId, senderId, newText) {
        const msgRef = this.messagesCollection(chatId).doc(messageId);
        return this.db.runTransaction(async (tx) => {
            const snap = await tx.get(msgRef);
            if (!snap.exists) {
                throw new AppError_1.NotFoundError(`Message ${messageId} not found in chat ${chatId}`);
            }
            const data = snap.data();
            if (data.senderId !== senderId) {
                throw new AppError_1.ForbiddenError('Only the sender can edit this message');
            }
            if (data.isDeleted) {
                throw new AppError_1.BadRequestError('Cannot edit a deleted message');
            }
            const now = firestore_1.Timestamp.now();
            const updated = {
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
    async deleteMessage(chatId, messageId, senderId) {
        const msgRef = this.messagesCollection(chatId).doc(messageId);
        return this.db.runTransaction(async (tx) => {
            const snap = await tx.get(msgRef);
            if (!snap.exists) {
                throw new AppError_1.NotFoundError(`Message ${messageId} not found in chat ${chatId}`);
            }
            const data = snap.data();
            if (data.senderId !== senderId) {
                throw new AppError_1.ForbiddenError('Only the sender can delete this message');
            }
            if (data.isDeleted) {
                return this.mapMessage(snap.id, data);
            }
            const now = firestore_1.Timestamp.now();
            const deletedText = '[Message deleted]';
            const updated = {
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
exports.FirestoreRepository = FirestoreRepository;
//# sourceMappingURL=firestoreRepository.js.map