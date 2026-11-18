"use client";

import { useSyncExternalStore } from "react";
import type { ChatMessage } from "./types";

/**
 * Keeps a conversation on screen while the student moves between pages.
 * There's one for study help on the home screen and one for the everyday
 * Chat page; "New chat" clears it. The server keeps the conversation the AI
 * sees; this only remembers its id.
 */
const EMPTY: ChatMessage[] = [];

export type ChatStore = ReturnType<typeof createChatStore>;

function createChatStore() {
  let messages: ChatMessage[] = EMPTY;
  let chatId: string | undefined;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());
  return {
    get: () => messages,
    chatId: () => chatId,
    add(message: ChatMessage) {
      messages = [...messages, message];
      if (message.chatId) chatId = message.chatId;
      emit();
    },
    /** Shows a saved conversation, e.g. one picked from the chat history. */
    load(saved: ChatMessage[]) {
      messages = saved;
      chatId = saved.find((m) => m.chatId)?.chatId;
      emit();
    },
    clear() {
      messages = EMPTY;
      chatId = undefined;
      emit();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Study help on the home screen. */
export const chatStore = createChatStore();
/** The everyday Chat page. */
export const generalChatStore = createChatStore();

export function useChatMessages(store: ChatStore = chatStore) {
  return useSyncExternalStore(store.subscribe, store.get, () => EMPTY);
}
