/**
 * The last value of each topic the PC sent. Kept while offline, so screens
 * can show what they had (dimmed) instead of going blank.
 */
import type { Topic, Topics } from "@duri/protocol";
import { useSyncExternalStore } from "react";

const values = new Map<Topic, unknown>();
const listeners = new Map<Topic, Set<() => void>>();

export function setTopic(topic: Topic, data: unknown) {
  values.set(topic, data);
  listeners.get(topic)?.forEach((l) => l());
}

/** Calls back on every new value, outside components; returns how to stop. */
export function onTopic(topic: Topic, listener: (data: unknown) => void): () => void {
  let set = listeners.get(topic);
  if (!set) listeners.set(topic, (set = new Set()));
  const l = () => listener(values.get(topic));
  set.add(l);
  return () => {
    set.delete(l);
  };
}

/** The latest value without subscribing a component (for animation loops). */
export function getTopic<T extends Topic>(topic: T): Topics[T] | undefined {
  return values.get(topic) as Topics[T] | undefined;
}

export function clearTopics() {
  const topics = [...values.keys()];
  values.clear();
  topics.forEach((t) => listeners.get(t)?.forEach((l) => l()));
}

export function useTopic<T extends Topic>(topic: T): Topics[T] | undefined {
  return useSyncExternalStore(
    (l) => {
      let set = listeners.get(topic);
      if (!set) listeners.set(topic, (set = new Set()));
      set.add(l);
      return () => set.delete(l);
    },
    () => values.get(topic) as Topics[T] | undefined,
  );
}
