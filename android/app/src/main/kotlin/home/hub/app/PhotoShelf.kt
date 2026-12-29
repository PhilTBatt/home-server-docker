package home.hub.app

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File

class PhotoShelf : ContentProvider() {
    override fun onCreate() = true

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor = ParcelFileDescriptor.open(photoIn(requireContext()), ParcelFileDescriptor.parseMode(mode))

    override fun getType(uri: Uri) = "image/jpeg"

    override fun query(uri: Uri, columns: Array<out String>?, where: String?, values: Array<out String>?, order: String?): Cursor {
        val asked = columns ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        val row = asked.map { if (it == OpenableColumns.DISPLAY_NAME) "photo.jpg" else if (it == OpenableColumns.SIZE) photoIn(requireContext()).length() else null }
        return MatrixCursor(asked, 1).apply { addRow(row) }
    }

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null

    override fun update(uri: Uri, values: ContentValues?, where: String?, args: Array<out String>?) = 0

    override fun delete(uri: Uri, where: String?, args: Array<out String>?) = 0

    companion object {
        private fun photoIn(context: Context) = File(context.cacheDir, "photo.jpg")

        fun fresh(context: Context): Uri {
            photoIn(context).writeBytes(ByteArray(0))
            return Uri.parse("content://home.hub.app.photo/${System.currentTimeMillis()}")
        }
    }
}
