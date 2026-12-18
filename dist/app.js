"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const cors_1 = __importDefault(require("cors"));
const express_1 = __importDefault(require("express"));
const helmet_1 = __importDefault(require("helmet"));
const errorHandler_1 = require("./middleware/errorHandler");
const chatRoutes_1 = require("./routes/chatRoutes");
const userRoutes_1 = require("./routes/userRoutes");
function createApp({ chatService }) {
    const app = (0, express_1.default)();
    app.use((0, helmet_1.default)());
    app.use((0, cors_1.default)());
    app.use(express_1.default.json({ limit: '1mb' }));
    app.get('/health', (_req, res) => {
        res.status(200).json({ status: 'ok' });
    });
    const userRouter = (0, userRoutes_1.createUserRouter)(chatService);
    app.use('/chat', (0, chatRoutes_1.createChatRouter)(chatService));
    app.use('/user', userRouter);
    app.use('/users', userRouter);
    app.use(errorHandler_1.notFoundHandler);
    app.use(errorHandler_1.errorHandler);
    return app;
}
//# sourceMappingURL=app.js.map