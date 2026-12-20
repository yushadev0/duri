package com.yushadev0.durinative

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import java.io.IOException

/** Adds a file to the photo library or to Downloads. No permission needed for what the app adds itself, from Android 10. */
internal fun saveToMediaStore(context: Context, uri: String, name: String, photos: Boolean): Boolean {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) throw IOException("needs Android 10")
  val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"
  val (collection, folder) = when {
    !photos -> MediaStore.Downloads.EXTERNAL_CONTENT_URI to Environment.DIRECTORY_DOWNLOADS
    mime.startsWith("video/") -> MediaStore.Video.Media.EXTERNAL_CONTENT_URI to Environment.DIRECTORY_MOVIES
    else -> MediaStore.Images.Media.EXTERNAL_CONTENT_URI to Environment.DIRECTORY_PICTURES
  }
  val resolver = context.contentResolver
  val values = ContentValues().apply {
    put(MediaStore.MediaColumns.DISPLAY_NAME, name)
    put(MediaStore.MediaColumns.MIME_TYPE, mime)
    put(MediaStore.MediaColumns.RELATIVE_PATH, "$folder/Duri")
    // Nobody sees it half copied.
    put(MediaStore.MediaColumns.IS_PENDING, 1)
  }
  val to = resolver.insert(collection, values) ?: throw IOException("no place for it")
  try {
    val from = resolver.openInputStream(Uri.parse(uri)) ?: throw IOException("no file")
    from.use { source -> (resolver.openOutputStream(to) ?: throw IOException("no place for it")).use { source.copyTo(it, 256 * 1024) } }
    resolver.update(to, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
  } catch (e: IOException) {
    resolver.delete(to, null, null)
    throw e
  }
  return true
}
