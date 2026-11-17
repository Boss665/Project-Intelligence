"use client";

import { useSyncExternalStore } from "react";
import type { ChatMessage } from "./types";

/**
 * Keeps a conversation while the student moves between pages. There's one
 * for study help on the home screen and one for the everyday Chat page;
 * "New chat" clears it.
 */
const EMPTY: ChatMessage[] = [];

export type ChatStore = ReturnType<typeof createChatStore>;

function createChatStore() {
  let messages: ChatMessage[] = EMPTY;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());
  return {
    get: () => messages,
    add(message: ChatMessage) {
      messages = [...messages, message];
      emit();
    },
    clear() {
      messages = EMPTY;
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
