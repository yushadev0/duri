package com.yushadev0.durinative

import android.content.Context
import android.net.Uri
import android.os.SystemClock
import android.util.Base64
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.DataInputStream
import java.io.EOFException
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.GeneralSecurityException
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

class TransferOptions : Record {
  @Field val id: String = ""
  @Field val host: String = ""
  @Field val port: Int = 0

  /** Base64url, from the PC's answer to `files.open`. */
  @Field val ticket: String = ""
  @Field val up: String = ""
  @Field val down: String = ""

  /** To the PC; else from it. */
  @Field val send: Boolean = true

  /** The file to read, or the one to add to. */
  @Field val uri: String = ""
  @Field val offset: Double = 0.0
  @Field val size: Double = 0.0
}

private const val PIECE = 256 * 1024
private const val TAG = 16
private const val STALL_MS = 20_000
private const val VERDICT_MS = 120_000

/** The file on this phone, not the connection. */
private class DiskError(cause: Exception) : Exception(cause)

/** The sum is wrong; nothing of it can be used. */
private class Corrupt : Exception()

private inline fun <T> disk(body: () -> T): T =
  try {
    body()
  } catch (e: IOException) {
    throw DiskError(e)
  } catch (e: SecurityException) {
    throw DiskError(e)
  }

/**
 * One connection of a file to or from the PC. src-tauri/src/remote/files.rs is
 * the other end and says what goes over the wire. Blocking, for its own thread.
 */
class FileTransfer(private val context: Context, private val options: TransferOptions, private val progress: (Double) -> Unit) {
  private val socket = Socket()
  @Volatile private var cancelled = false
  private var told = 0L

  private val input by lazy { DataInputStream(socket.getInputStream().buffered(PIECE)) }
  private val output: OutputStream by lazy { socket.getOutputStream() }

  fun cancel() {
    cancelled = true
    try {
      socket.close()
    } catch (_: IOException) {
    }
  }

  /** "done", "lost", "disk", "corrupt" or "cancelled". */
  fun run(): String {
    val result = try {
      socket.use {
        connect()
        if (options.send) give() else take()
      }
      "done"
    } catch (_: DiskError) {
      "disk"
    } catch (_: Corrupt) {
      "corrupt"
    } catch (_: IOException) {
      "lost"
    } catch (_: GeneralSecurityException) {
      "lost"
    } catch (_: RuntimeException) {
      // An address that can't be one, a key that isn't one.
      "lost"
    }
    return if (cancelled && result != "done") "cancelled" else result
  }

  private fun connect() {
    socket.tcpNoDelay = true
    socket.connect(InetSocketAddress(options.host, options.port), 5000)
    socket.soTimeout = STALL_MS
    output.write("DURIFILE".toByteArray() + bytes(options.ticket))
  }

  private fun give() {
    val size = options.size.toLong()
    val seal = Sealer(options.up)
    val open = Sealer(options.down)
    val sum = MessageDigest.getInstance("SHA-256")
    disk { context.contentResolver.openInputStream(Uri.parse(options.uri)) ?: throw IOException("no file") }.use { file ->
      val buffer = ByteArray(PIECE)
      sumStart(file, buffer, sum)
      var done = options.offset.toLong()
      while (done < size) {
        val n = minOf(PIECE.toLong(), size - done).toInt()
        fill(file, buffer, n)
        sum.update(buffer, 0, n)
        output.write(seal.seal(buffer, n))
        done += n
        tell(done)
      }
    }
    val total = sum.digest()
    output.write(seal.seal(total, total.size))
    socket.soTimeout = VERDICT_MS
    if (!open.open(frame()).contentEquals(byteArrayOf(1))) throw Corrupt()
  }

  private fun take() {
    val size = options.size.toLong()
    val seal = Sealer(options.up)
    val open = Sealer(options.down)
    val sum = MessageDigest.getInstance("SHA-256")
    val path = Uri.parse(options.uri).path ?: throw DiskError(IOException("no path"))
    val offset = options.offset.toLong()
    if (offset > 0) disk { File(path).inputStream() }.use { sumStart(it, ByteArray(PIECE), sum) }
    disk { RandomAccessFile(path, "rw") }.use { file ->
      disk {
        file.setLength(offset)
        file.seek(offset)
      }
      var done = offset
      while (done < size) {
        val data = open.open(frame())
        if (data.isEmpty() || data.size > size - done) throw Corrupt()
        disk { file.write(data) }
        sum.update(data)
        done += data.size
        tell(done)
      }
      val right = open.open(frame()).contentEquals(sum.digest())
      if (right) disk { file.fd.sync() }
      output.write(seal.seal(byteArrayOf(if (right) 1 else 0), 1))
      if (!right) throw Corrupt()
    }
    // The PC closes once it has read the answer; closing first could lose it.
    try {
      input.read()
    } catch (_: IOException) {
    }
  }

  /** Sums what went over before, and leaves the file there. */
  private fun sumStart(file: InputStream, buffer: ByteArray, sum: MessageDigest) {
    var left = options.offset.toLong()
    while (left > 0) {
      val n = minOf(buffer.size.toLong(), left).toInt()
      fill(file, buffer, n)
      sum.update(buffer, 0, n)
      left -= n
    }
  }

  private fun fill(file: InputStream, buffer: ByteArray, count: Int) = disk {
    var at = 0
    while (at < count) {
      val n = file.read(buffer, at, count - at)
      if (n < 0) throw EOFException()
      at += n
    }
  }

  private fun tell(done: Long) {
    val now = SystemClock.elapsedRealtime()
    if (now - told < 150) return
    told = now
    progress(done.toDouble())
  }

  private fun frame(): ByteArray {
    val size = input.readInt()
    if (size < TAG || size > PIECE + TAG) throw IOException("length")
    return ByteArray(size).also { input.readFully(it) }
  }

  private class Sealer(key: String) {
    private val key = SecretKeySpec(bytes(key), "AES")
    private val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    private var count = 0L

    private fun start(mode: Int) {
      val nonce = ByteBuffer.allocate(12).order(ByteOrder.LITTLE_ENDIAN).putLong(count++).array()
      cipher.init(mode, key, GCMParameterSpec(TAG * 8, nonce))
    }

    /** With its length in front. */
    fun seal(data: ByteArray, size: Int): ByteArray {
      start(Cipher.ENCRYPT_MODE)
      val out = ByteArray(4 + size + TAG)
      ByteBuffer.wrap(out).putInt(size + TAG)
      cipher.doFinal(data, 0, size, out, 4)
      return out
    }

    fun open(frame: ByteArray): ByteArray {
      start(Cipher.DECRYPT_MODE)
      return cipher.doFinal(frame)
    }
  }

  companion object {
    private fun bytes(base64url: String): ByteArray = Base64.decode(base64url, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
  }
}
