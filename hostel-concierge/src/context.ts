/** Who is logged in. Set by the app at login; the LLM never supplies these values. */
export interface GuestContext {
  readonly guestId: string;
  readonly room: string;
}

/** Frozen: nothing (and no LLM) can change it after login. */
export const makeContext = (guestId: string, room: string): GuestContext =>
  Object.freeze({ guestId, room });
