package home.hub.app

import android.Manifest.permission.CAMERA
import android.Manifest.permission.POST_NOTIFICATIONS
import android.Manifest.permission.RECORD_AUDIO
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient.FileChooserParams
import android.webkit.WebSettings
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.TextView
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT
import java.io.IOException
import kotlin.concurrent.thread

class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var away: View
    private val timer = Handler(Looper.getMainLooper())
    private val back = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) OnBackInvokedCallback { goBack() } else null
    private var wanted = Page.HOME.address
    private var started = false
    private var backIsOurs = false
    private var failed = false
    private var engineGone = false
    private var askedToShow = false
    private var asking: PermissionRequest? = null
    private var picking: ValueCallback<Array<Uri>>? = null
    private var photo: Uri? = null

    private val signal = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) {
            timer.post { if (failed) tryAgain() }
        }
    }

    override fun onCreate(saved: Bundle?) {
        super.onCreate(saved)
        val all = FrameLayout(this)
        web = WebView(this)
        setUp(web)
        all.addView(web)
        away = layoutInflater.inflate(R.layout.away, all, false)
        away.findViewById<View>(R.id.away_retry).setOnClickListener { tryAgain() }
        all.addView(away)
        all.setOnApplyWindowInsetsListener { view, insets ->
            val taken = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
            view.setPadding(taken.left, taken.top, taken.right, taken.bottom)
            WindowInsets.CONSUMED
        }
        setContentView(all)
        wanted = saved?.getString(WANTED) ?: addressIn(intent) ?: Page.HOME.address
        web.loadUrl(wanted)
        if (saved == null) thread { HubWidget.showInPicker(this, samplePicture) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        wanted = addressIn(intent) ?: return
        if (!engineGone) web.loadUrl(wanted)
    }

    override fun onSaveInstanceState(out: Bundle) {
        super.onSaveInstanceState(out)
        out.putString(WANTED, wanted)
    }

    private fun addressIn(intent: Intent): String? {
        if (intent.action == Intent.ACTION_SEND) return shareAddress(intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT)?.toString(), intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString())
        return Page.entries.find { it.name == intent.getStringExtra(PAGE) }?.address
    }

    private fun setUp(web: WebView) {
        web.setBackgroundColor(getColor(R.color.hub_ground))
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString += " $APP_NAME"
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
        web.webViewClient = HubPages(this)
        web.webChromeClient = HubAsks(this)
        web.setDownloadListener { address, _, _, _, _ -> openInChrome(if (isHub(address)) address else web.url ?: Page.HOME.address) }
    }

    override fun onStart() {
        super.onStart()
        started = true
        getSystemService(ConnectivityManager::class.java).registerDefaultNetworkCallback(signal)
        if (failed) tryAgain()
    }

    override fun onPause() {
        super.onPause()
        keepLogin()
    }

    override fun onStop() {
        super.onStop()
        started = false
        getSystemService(ConnectivityManager::class.java).unregisterNetworkCallback(signal)
        timer.removeCallbacksAndMessages(null)
    }

    override fun onDestroy() {
        picking?.onReceiveValue(null)
        (web.parent as? ViewGroup)?.removeView(web)
        web.destroy()
        super.onDestroy()
    }

    private fun keepLogin() {
        val session = sessionIn(CookieManager.getInstance().getCookie(HUB))
        thread {
            try {
                if (session == null) Login(this).forget() else Login(this).keep(session)
            } catch (_: IOException) {
                return@thread
            }
            if (HubWidget.isOut(this)) Asking.now(this)
        }
    }

    fun moved(address: String) {
        if (away.visibility == View.GONE) wanted = worthReturningTo(address)
        if (web.canGoBack() == backIsOurs) return
        backIsOurs = !backIsOurs
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || back == null) return
        if (backIsOurs) onBackInvokedDispatcher.registerOnBackInvokedCallback(PRIORITY_DEFAULT, back) else onBackInvokedDispatcher.unregisterOnBackInvokedCallback(back)
    }

    private fun goBack() {
        if (engineGone) return tryAgain()
        clearAway()
        web.goBack()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        @Suppress("DEPRECATION")
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU && backIsOurs) goBack() else super.onBackPressed()
    }

    fun arrived() {
        if (failed) return
        triesSoFar = 0
        wanted = worthReturningTo(web.url)
        away.visibility = View.GONE
        mayShowTrain()
    }

    private fun mayShowTrain() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        if (askedToShow || checkSelfPermission(POST_NOTIFICATIONS) == PERMISSION_GRANTED) return
        if (!HubWidget.isOut(this) || Kept(this).read().answer?.trains == null) return
        askedToShow = true
        requestPermissions(arrayOf(POST_NOTIFICATIONS), FOR_TRAIN)
    }

    fun couldNotReach(why: String, address: String? = null) {
        if (failed) return
        failed = true
        if (address != null && isHub(address)) wanted = address
        val wait = minOf(3 shl triesSoFar, 30)
        triesSoFar = minOf(triesSoFar + 1, 4)
        away.findViewById<TextView>(R.id.away_words).text = getString(R.string.away_words, why, wait)
        away.findViewById<View>(R.id.away_about).visibility = View.VISIBLE
        away.visibility = View.VISIBLE
        timer.removeCallbacksAndMessages(null)
        if (started) timer.postDelayed(::tryAgain, wait * 1000L)
    }

    private fun clearAway() {
        timer.removeCallbacksAndMessages(null)
        away.findViewById<View>(R.id.away_about).visibility = View.INVISIBLE
        failed = false
    }

    private fun tryAgain() {
        clearAway()
        if (engineGone) return recreate()
        if (web.url?.substringBefore('#') == wanted.substringBefore('#')) web.reload() else web.loadUrl(wanted)
    }

    fun engineStopped() {
        engineGone = true
        couldNotReach("The page stopped working")
    }

    fun openInChrome(address: String) {
        val chrome = Intent(Intent.ACTION_VIEW, Uri.parse(address)).setPackage("com.android.chrome")
        try {
            startActivity(chrome)
        } catch (_: ActivityNotFoundException) {
            openOutside(address)
        }
    }

    fun openOutside(address: String) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(address)).addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            return
        }
    }

    fun askFor(request: PermissionRequest) {
        asking?.deny()
        asking = request
        val missing = request.resources.mapNotNull(phonePermissions::get).filter { checkSelfPermission(it) != PERMISSION_GRANTED }
        if (missing.isEmpty()) answerPage() else requestPermissions(missing.toTypedArray(), FOR_PAGE)
    }

    fun stopAskingFor(request: PermissionRequest) {
        if (asking === request) asking = null
    }

    private fun answerPage() {
        val request = asking ?: return
        asking = null
        val allowed = request.resources.filter { resource -> phonePermissions[resource]?.let { checkSelfPermission(it) == PERMISSION_GRANTED } == true }
        if (allowed.isEmpty()) request.deny() else request.grant(allowed.toTypedArray())
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, permissions, results)
        if (code == FOR_PAGE) answerPage()
        if (code == FOR_PHOTO) if (results.firstOrNull() == PERMISSION_GRANTED) takePhoto() else pick(null)
    }

    fun choose(wanted: FileChooserParams, answer: ValueCallback<Array<Uri>>): Boolean {
        picking?.onReceiveValue(null)
        picking = answer
        val pictures = wanted.acceptTypes.isNotEmpty() && wanted.acceptTypes.all { it.startsWith("image/") }
        val many = wanted.mode == FileChooserParams.MODE_OPEN_MULTIPLE
        when {
            pictures && wanted.isCaptureEnabled -> if (checkSelfPermission(CAMERA) == PERMISSION_GRANTED) takePhoto() else requestPermissions(arrayOf(CAMERA), FOR_PHOTO)
            pictures && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> startPicking(Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*").apply { if (many) putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, 20) })
            else -> startPicking(Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(if (pictures) "image/*" else "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many))
        }
        return true
    }

    private fun takePhoto() {
        val place = PhotoShelf.fresh(this)
        photo = place
        val write = Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION
        startPicking(Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, place).addFlags(write))
    }

    private fun startPicking(intent: Intent) {
        try {
            @Suppress("DEPRECATION")
            startActivityForResult(intent, FOR_FILES)
        } catch (_: ActivityNotFoundException) {
            pick(null)
        }
    }

    private fun pick(chosen: Array<Uri>?) {
        picking?.onReceiveValue(chosen)
        picking = null
        photo = null
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(code, result, data)
        if (code != FOR_FILES) return
        if (result != RESULT_OK) return pick(null)
        val taken = photo
        val several = data?.clipData?.let { clip -> (0 until clip.itemCount).map { clip.getItemAt(it).uri } }
        pick(if (taken != null) arrayOf(taken) else (several ?: listOfNotNull(data?.data)).toTypedArray())
    }

    companion object {
        const val PAGE = "page"
        private const val WANTED = "wanted"
        private var triesSoFar = 0
        private const val FOR_PAGE = 1
        private const val FOR_PHOTO = 2
        private const val FOR_FILES = 3
        private const val FOR_TRAIN = 4
        private val phonePermissions = mapOf(
            PermissionRequest.RESOURCE_VIDEO_CAPTURE to CAMERA,
            PermissionRequest.RESOURCE_AUDIO_CAPTURE to RECORD_AUDIO,
        )
    }
}
