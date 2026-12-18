"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPostgresPool = createPostgresPool;
exports.initializePostgresSchema = initializePostgresSchema;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const pg_1 = require("pg");
function createPostgresPool(databaseUrl) {
    return new pg_1.Pool({
        connectionString: databaseUrl,
    });
}
async function initializePostgresSchema(pool) {
    const schemaPath = node_path_1.default.resolve(__dirname, 'schema.sql');
    const schemaSql = node_fs_1.default.readFileSync(schemaPath, 'utf8');
    await pool.query(schemaSql);
}
//# sourceMappingURL=postgres.js.map