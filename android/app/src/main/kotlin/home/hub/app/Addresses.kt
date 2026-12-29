package home.hub.app


const val HUB = "https://hub.home"
const val APP_NAME = "HomeHubApp/1"

enum class Page(val address: String) {
    HOME("$HUB/"),
    TRAIN("$HUB/#travel/now"),
    TODAY("$HUB/#calendar"),
}

enum class Goes { HERE, CHROME, BROWSER, NOWHERE }

val needsChrome = setOf<String>()

private val hubAddress = Regex("https://hub\\.home(/[^?#]*)?([?#].*)?")
private val webAddress = Regex("https?://[^/?#\\s]+.*", RegexOption.IGNORE_CASE)

fun isHub(address: String?): Boolean = address != null && hubAddress.matches(address)

fun whereGoes(address: String, inFrame: Boolean, chromeOnly: Set<String> = needsChrome): Goes {
    val hub = hubAddress.matchEntire(address)
    if (hub != null) return if (hub.groupValues[1] in chromeOnly) Goes.CHROME else Goes.HERE
    if (inFrame) return if (address == "about:blank" || address == "about:srcdoc") Goes.HERE else Goes.NOWHERE
    return if (webAddress.matches(address)) Goes.BROWSER else Goes.NOWHERE
}

fun worthReturningTo(address: String?): String = if (address != null && isHub(address) && !address.startsWith("$HUB/share.html")) address else Page.HOME.address
