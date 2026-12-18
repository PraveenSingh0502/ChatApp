# Chat Backend (PostgreSQL + Firebase Firestore)

A strictly-typed Node.js + TypeScript chat backend using **PostgreSQL** for users, chats, and membership, and **Firebase Firestore** for messages, read receipts, and last-seen tracking.

## Architecture

- **PostgreSQL (`src/db/schema.sql`, `src/repositories/relational/postgresRepository.ts`)**
  - `users`: User profiles
  - `chats`: 1:1 (`direct`) and group (`group`) chats; 1:1 chats enforce idempotency with a unique deterministic `direct_key`
  - `chat_members`: Chat membership & roles (`admin`, `member`)
- **Firebase Firestore (`src/repositories/firestore/firestoreRepository.ts`)**
  - `chats/{chatId}/messages/{messageId}`: Messages with `createdAt`, `editedAt`, `deletedAt`, `isDeleted`, and `readBy` map (`{ [userId]: Timestamp }`)
  - `chats/{chatId}/lastSeen/{userId}`: Per-user last seen tracking (`messageId`, `seenAt`)
- **Express 5 + Zod (`src/routes/`)**
  - Request validation with Zod and centralized error handling (`src/middleware/errorHandler.ts`)

## Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
```
By default, `.env.example` is pre-configured for local PostgreSQL + Firestore Emulator via Docker Compose. For production Firebase, set `GOOGLE_APPLICATION_CREDENTIALS` or `FIREBASE_PROJECT_ID` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` instead of `FIRESTORE_EMULATOR_HOST`.

### 3. Start PostgreSQL & Firestore Emulator (optional via Docker)
```bash
docker compose up -d
```
Schema initialization (`src/db/schema.sql`) also runs automatically on server startup.

### 4. Run the server
```bash
npm run dev
```

### 5. Typecheck, Build & Test
```bash
npm run typecheck
npm run build
npm test
```

## API Reference

### Core Endpoints

1. **Create or Get 1:1 Chat**
   - `POST /chat/create`
   - Body: `{ "userAId": "alice", "userBId": "bob" }`
   - Output: `{ "chatId": "...", "created": true, "chat": { ... } }`
   - Idempotent regardless of `(userAId, userBId)` order.

2. **Send Message**
   - `POST /chat/:chatId/message/send`
   - Body: `{ "senderId": "alice", "text": "Hello!" }`
   - Stores message in Firestore with timestamp after verifying chat membership in PostgreSQL.

3. **Get Messages**
   - `GET /chat/:chatId/messages?limit=50&order=asc`
   - Optional query params: `limit` (1–200, default `50`), `order` (`asc` | `desc`, default `asc`), `before` (ISO timestamp cursor), `userId` (membership check).

4. **Mark Message Read**
   - `POST /chat/:chatId/message/:messageId/read`
   - Body: `{ "userId": "bob" }`
   - Updates `readBy[userId]` read receipt in Firestore.

5. **Update Last Seen Message**
   - `POST /chat/:chatId/lastseen`
   - Body: `{ "userId": "bob", "messageId": "..." }`
   - Updates `chats/{chatId}/lastSeen/{userId}` in Firestore after validating chat membership and message existence.
   - Companion read endpoint: `GET /chat/:chatId/lastseen`

6. **List User Chats**
   - `GET /user/:userId/chats` (also available at `/users/:userId/chats`)
   - Returns all chats the user belongs to with `memberIds` and member metadata from PostgreSQL.

### Bonus Endpoints

- **Group Chats**
  - `POST /chat/group` — `{ "name": "Team", "creatorId": "alice", "memberIds": ["bob", "charlie"] }`
  - `GET /chat/:chatId` — Fetch chat details and members
  - `PATCH /chat/:chatId` — Rename group (`{ "actorId": "alice", "name": "New Name" }`)
  - `POST /chat/:chatId/members` — Add members (`{ "actorId": "alice", "memberIds": ["dave"] }`)
  - `DELETE /chat/:chatId/members/:userId` — Remove member or leave group (`{ "actorId": "alice" }`)
- **Message Edit & Soft Delete**
  - `PATCH /chat/:chatId/message/:messageId` — `{ "senderId": "alice", "text": "Updated text" }`
  - `DELETE /chat/:chatId/message/:messageId` — `{ "senderId": "alice" }`
- **Users**
  - `POST /users` — Upsert user (`{ "id": "alice", "username": "alice", "displayName": "Alice", "email": "alice@example.com" }`)
  - `GET /users` — List users
  - `GET /users/:userId` — Get user by ID
