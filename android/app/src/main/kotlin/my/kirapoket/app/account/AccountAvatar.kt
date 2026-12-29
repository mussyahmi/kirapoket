package my.kirapoket.app.account

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import my.kirapoket.R
import java.net.HttpURLConnection
import java.net.URL

/** Photos already fetched, so reopening the sheet does not download again. */
private val CACHE = LruCache<String, Bitmap>(4)

private suspend fun fetch(url: String): Bitmap? = CACHE.get(url) ?: withContext(Dispatchers.IO) {
    runCatching {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.connectTimeout = 8000
        conn.readTimeout = 8000
        try {
            conn.inputStream.use { BitmapFactory.decodeStream(it) }
        } finally {
            conn.disconnect()
        }
    }.getOrNull()?.also { CACHE.put(url, it) }
}

/** Who is signed in, as the header and the account sheet show them. */
data class AccountLook(val name: String?, val email: String?, val photo: String?) {
    val initial: Char? get() = (name?.takeIf { it.isNotBlank() } ?: email)?.trim()?.firstOrNull()?.uppercaseChar()
}

/**
 * The account's photo, as MariSolat's AvatarAkaun: the initial on the brand
 * colour while it loads or when it fails (offline), the photo over it once
 * it arrives. The same as the web and iPhone.
 */
@Composable
fun AccountAvatar(look: AccountLook, size: Dp, fontSize: TextUnit, modifier: Modifier = Modifier) {
    val scheme = MaterialTheme.colorScheme
    val image by produceState(look.photo?.let { CACHE.get(it) }, look.photo) { value = look.photo?.let { fetch(it) } }
    // The brand circle is only for the initial: under a loaded photo it
    // showed as an orange ring round the photo's edge.
    val photo = image
    Box(modifier.size(size).clip(CircleShape), contentAlignment = Alignment.Center) {
        if (photo != null) {
            Image(photo.asImageBitmap(), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        } else {
            Box(Modifier.fillMaxSize().background(scheme.primary), contentAlignment = Alignment.Center) {
                val initial = look.initial
                if (initial != null) {
                    Text(initial.toString(), color = scheme.onPrimary, fontWeight = FontWeight.SemiBold, fontSize = fontSize)
                } else {
                    Icon(painterResource(R.drawable.ic_account), null, tint = scheme.onPrimary, modifier = Modifier.size(size * 0.5f))
                }
            }
        }
    }
}
