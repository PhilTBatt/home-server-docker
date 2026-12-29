package home.hub.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.io.IOException
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.ProviderException
import java.security.UnrecoverableKeyException
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private const val STORE = "AndroidKeyStore"
private const val KEY_NAME = "hub-login"
private const val CIPHER = "AES/GCM/NoPadding"
private const val START_BYTES = 12
private val sessionPattern = Regex("(?:^|; )hub_session=([A-Za-z0-9_-]{43})(?:;|$)")

fun sessionIn(cookies: String?): String? = cookies?.let { sessionPattern.find(it)?.groupValues?.get(1) }

class LoginTrouble(why: Exception) : IOException("The phone's key store didn't answer", why)

class Login(context: Context) {
    private val file = File(context.noBackupFilesDir, "login")

    fun read(): String? = synchronized(oneAtATime) {
        if (!file.exists()) return null
        try {
            return opened(file.readBytes())
        } catch (_: AEADBadTagException) {
            forget()
        } catch (_: UnrecoverableKeyException) {
            forget()
        } catch (_: IllegalArgumentException) {
            forget()
        } catch (why: GeneralSecurityException) {
            throw LoginTrouble(why)
        } catch (why: ProviderException) {
            throw LoginTrouble(why)
        }
        return null
    }

    fun keep(session: String): Unit = synchronized(oneAtATime) {
        if (session == read()) return
        try {
            val cipher = Cipher.getInstance(CIPHER)
            cipher.init(Cipher.ENCRYPT_MODE, key())
            val next = File(file.path + ".new")
            next.writeBytes(cipher.iv + cipher.doFinal(session.toByteArray()))
            if (!next.renameTo(file)) throw IOException("The login couldn't be kept")
        } catch (why: GeneralSecurityException) {
            throw LoginTrouble(why)
        } catch (why: ProviderException) {
            throw LoginTrouble(why)
        }
    }

    fun forget(refused: String? = null): Unit = synchronized(oneAtATime) {
        if (refused == null || refused == read()) file.delete()
    }

    private fun opened(sealed: ByteArray): String {
        val cipher = Cipher.getInstance(CIPHER)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, sealed, 0, START_BYTES))
        return String(cipher.doFinal(sealed, START_BYTES, sealed.size - START_BYTES))
    }

    private fun key(): SecretKey {
        val store = KeyStore.getInstance(STORE).apply { load(null) }
        (store.getKey(KEY_NAME, null) as? SecretKey)?.let { return it }
        val rules = KeyGenParameterSpec.Builder(KEY_NAME, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build()
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE).apply { init(rules) }.generateKey()
    }

    private companion object {
        val oneAtATime = Any()
    }
}
