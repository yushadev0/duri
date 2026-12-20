/** Duri's own native code. Null in a build from before it. */
import { NativeModule, requireOptionalNativeModule } from "expo";

export interface TransferOptions {
  id: string;
  host: string;
  port: number;
  /** From the PC's answer to `files.open`. */
  ticket: string;
  up: string;
  down: string;
  /** To the PC; else from it. */
  send: boolean;
  /** The file to read, or the one to add to. */
  uri: string;
  offset: number;
  size: number;
}

/** "lost": the connection dropped, and it can go on with a new ticket. "disk": the file on this phone. */
export type TransferResult = "done" | "lost" | "disk" | "corrupt" | "cancelled";

type Events = {
  onProgress(event: { id: string; done: number }): void;
};

declare class DuriNative extends NativeModule<Events> {
  /** iOS: listens on the phone itself for the PC's cable tunnel (ios/CableRelay.swift). Nothing to do on Android. */
  startRelay(): void;
  /** Whether the PC can be reached over the cable now, at 127.0.0.1. */
  cableReady(): Promise<boolean>;
  /** One connection of a file; `onProgress` says how far it is. */
  transfer(options: TransferOptions): Promise<TransferResult>;
  cancelTransfer(id: string): void;
  /** Rejects when it didn't work or isn't allowed. */
  saveToPhotos(uri: string, name: string): Promise<boolean>;
  /** iOS asks where, and gives false when the person changed their mind; Android puts it in Downloads. */
  saveToFiles(uri: string, name: string): Promise<boolean>;
}

export default requireOptionalNativeModule<DuriNative>("DuriNative");
