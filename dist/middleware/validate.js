"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseWithSchema = parseWithSchema;
exports.validateBody = validateBody;
const AppError_1 = require("../errors/AppError");
function parseWithSchema(schema, data) {
    const result = schema.safeParse(data);
    if (!result.success) {
        const details = result.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
        }));
        throw new AppError_1.BadRequestError('Validation failed', details);
    }
    return result.data;
}
function validateBody(schema) {
    return (req, _res, next) => {
        req.body = parseWithSchema(schema, req.body);
        next();
    };
}
//# sourceMappingURL=validate.js.map