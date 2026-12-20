package com.yushadev0.durinative

import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Socket
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.thread

/** The PC's port, which its adb forwards from this phone over the cable. */
private const val CABLE_PORT = 47322

class DuriNativeModule : Module() {
  private val transfers = ConcurrentHashMap<String, FileTransfer>()

  private fun save(uri: String, name: String, photos: Boolean): Boolean =
    saveToMediaStore(appContext.reactContext ?: throw Exceptions.ReactContextLost(), uri, name, photos)

  override fun definition() = ModuleDefinition {
    Name("DuriNative")

    Events("onProgress")

    // On Android the PC's adb forwards 127.0.0.1 by itself.
    Function("startRelay") { }

    AsyncFunction("cableReady") {
      try {
        Socket().use { it.connect(InetSocketAddress("127.0.0.1", CABLE_PORT), 300) }
        true
      } catch (_: IOException) {
        false
      }
    }

    AsyncFunction("transfer") { options: TransferOptions, promise: Promise ->
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      val id = options.id
      val transfer = FileTransfer(context, options) { done -> sendEvent("onProgress", mapOf("id" to id, "done" to done)) }
      transfers.put(id, transfer)?.cancel()
      thread(name = "duri-file") {
        val result = transfer.run()
        transfers.remove(id, transfer)
        promise.resolve(result)
      }
    }

    AsyncFunction("saveToPhotos") { uri: String, name: String -> save(uri, name, true) }
    AsyncFunction("saveToFiles") { uri: String, name: String -> save(uri, name, false) }

    Function("cancelTransfer") { id: String ->
      transfers[id]?.let { thread { it.cancel() } }
      Unit
    }

    OnDestroy {
      transfers.values.forEach { thread { it.cancel() } }
    }
  }
}
