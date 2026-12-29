package home.hub.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AddressesTest {
    @Test
    fun `only the hub over https is the hub`() {
        listOf("https://hub.home/", "https://hub.home", "https://hub.home/share.html?text=a#b").forEach { assertTrue(it, isHub(it)) }
        listOf(
            "http://hub.home/", "https://hub.home.example.com/", "https://hub.home:8443/", "https://hub.home@example.com/", "https://someone@hub.home/",
            "https://example.com/hub.home", "https://hub.home\\@example.com/", "https://HUB.home.", "file:///hub.home", "javascript:alert(1)", "", null,
        ).forEach { assertFalse("$it", isHub(it)) }
    }

    @Test
    fun `the hub stays here, the web goes to the browser, and anything else goes nowhere`() {
        assertEquals(Goes.HERE, whereGoes("https://hub.home/#travel/now", false))
        assertEquals(Goes.BROWSER, whereGoes("https://example.com/a", false))
        listOf("http://films.home/", "https://example.com/?utm=a|b{c}", "https://my_files.example.com/", "https://example.com/100%", "https://hub.home.example.com/").forEach { assertEquals(it, Goes.BROWSER, whereGoes(it, false)) }
        assertEquals(Goes.HERE, whereGoes("https://hub.home/index.html?q=a|b", false))
        listOf("intent://scan/#Intent;scheme=zxing;end", "file:///sdcard/a", "content://media/1", "javascript:alert(1)", "tel:123", "https://", "https:///a", "not an address").forEach { assertEquals(it, Goes.NOWHERE, whereGoes(it, false)) }
    }

    @Test
    fun `a frame inside a page can only hold the hub`() {
        assertEquals(Goes.HERE, whereGoes("https://hub.home/tiny.html", true))
        assertEquals(Goes.HERE, whereGoes("about:srcdoc", true))
        assertEquals(Goes.NOWHERE, whereGoes("https://sandbox.home/", true))
        assertEquals(Goes.NOWHERE, whereGoes("https://example.com/", true))
    }

    @Test
    fun `a page the web view can't do opens in Chrome`() {
        val chromeOnly = setOf("/pico.html")
        assertEquals(Goes.CHROME, whereGoes("https://hub.home/pico.html?board=w", false, chromeOnly))
        assertEquals(Goes.HERE, whereGoes("https://hub.home/pico.html.old", false, chromeOnly))
        assertEquals(Goes.BROWSER, whereGoes("https://example.com/pico.html", false, chromeOnly))
    }

    @Test
    fun `it goes back to the page he was on, but never to an old share or another site`() {
        assertEquals("https://hub.home/#travel/now", worthReturningTo("https://hub.home/#travel/now"))
        listOf("https://hub.home/share.html?text=old", "https://hub.home/share.html", "https://example.com/", "about:blank", null).forEach { assertEquals("https://hub.home/", worthReturningTo(it)) }
    }

    @Test
    fun `a share is the address the hub's own share page reads`() {
        assertEquals("https://hub.home/share.html?title=A+page&text=https%3A%2F%2Fexample.com%2F%3Fa%3D1%26b%3D2%23c", shareAddress("A page", "https://example.com/?a=1&b=2#c"))
        assertEquals("https://hub.home/share.html?text=50%25+off", shareAddress(null, "50% off"))
        assertTrue(isHub(shareAddress("\u2019\ud83d\ude82", "a\nb")))
        assertEquals(SHARED_WORDS_MOST + "https://hub.home/share.html?text=".length, shareAddress("", "a".repeat(9000)).length)
    }

    @Test
    fun `the login is picked out of the cookies, and the hub's own token never is`() {
        val session = "aB3-_".repeat(8) + "xyz"
        assertEquals(session, sessionIn("a=b; hub_session=$session; c=d"))
        assertEquals(session, sessionIn("hub_session=$session"))
        assertEquals(null, sessionIn("hub_token=$session"))
        assertEquals(null, sessionIn("not_hub_session=$session"))
        assertEquals(null, sessionIn("hub_session=short"))
        assertEquals(null, sessionIn(null))
    }
}
