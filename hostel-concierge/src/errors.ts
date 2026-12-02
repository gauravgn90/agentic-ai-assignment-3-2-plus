/** An agent hit its model-call or tool-call cap for this request. */
export class LimitExceeded extends Error {}

/** An agent tried to use a tool outside its allow-list. */
export class ToolNotAllowed extends Error {}
