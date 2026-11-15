"use client";

import { useSyncExternalStore } from "react";
import type { ChatMessage } from "./types";

/**
 * Keeps the current home-screen conversation while the student moves
 * between pages. "New chat" clears it.
 */
const EMPTY: ChatMessage[] = [];
let messages: ChatMessage[] = EMPTY;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export const chatStore = {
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
    return () => listeners.delete(listener);
  },
};

export function useChatMessages() {
  return useSyncExternalStore(chatStore.subscribe, chatStore.get, () => EMPTY);
}
