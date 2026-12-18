"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initFirestore = initFirestore;
const app_1 = require("firebase-admin/app");
const firestore_1 = require("firebase-admin/firestore");
function initFirestore(env) {
    if ((0, app_1.getApps)().length === 0) {
        if (env.FIRESTORE_EMULATOR_HOST) {
            (0, app_1.initializeApp)({
                projectId: env.FIREBASE_PROJECT_ID || 'chat-backend-local',
            });
        }
        else if (env.FIREBASE_PROJECT_ID &&
            env.FIREBASE_CLIENT_EMAIL &&
            env.FIREBASE_PRIVATE_KEY) {
            (0, app_1.initializeApp)({
                credential: (0, app_1.cert)({
                    projectId: env.FIREBASE_PROJECT_ID,
                    clientEmail: env.FIREBASE_CLIENT_EMAIL,
                    privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
                }),
            });
        }
        else if (env.GOOGLE_APPLICATION_CREDENTIALS) {
            (0, app_1.initializeApp)({
                credential: (0, app_1.applicationDefault)(),
                ...(env.FIREBASE_PROJECT_ID ? { projectId: env.FIREBASE_PROJECT_ID } : {}),
            });
        }
        else {
            throw new Error('Firebase credentials are not configured. Set FIRESTORE_EMULATOR_HOST, GOOGLE_APPLICATION_CREDENTIALS, or FIREBASE_PROJECT_ID/FIREBASE_CLIENT_EMAIL/FIREBASE_PRIVATE_KEY.');
        }
    }
    return (0, firestore_1.getFirestore)();
}
//# sourceMappingURL=firestore.js.map