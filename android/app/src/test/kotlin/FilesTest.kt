import com.dotmoon.manilla.*
import org.junit.Assert.*
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class FilesTest {
    @get:Rule val temp = TemporaryFolder()
    private lateinit var home: File
    private fun put(path: String, text: String = path) = File(home, path).apply { parentFile!!.mkdirs(); writeText(text) }
    private fun said(go: () -> Unit) = try { go(); null } catch (e: Problem) { e.text }
    @Before fun begin() { home = temp.newFolder("home") }

    @Test fun nothingIsWrittenOver() {
        val a = put("a.txt", "one"); val into = File(home, "In").apply { mkdir() }; put("In/a.txt", "two")
        assertEquals("a 2.txt", File(Files.moveTo(listOf(a), into).pairs.single().second).name)
        assertEquals("two", File(into, "a.txt").readText()); assertEquals("one", File(into, "a 2.txt").readText())
        assertEquals("There is already one with that name.", said { Files.rename(File(into, "a.txt"), "a 2.txt") })
        assertEquals("one", File(into, "a 2.txt").readText())
        assertEquals("a 3.txt", File(Files.copy(listOf(File(into, "a 2.txt")), into).pairs.single().second).name)
    }
    @Test fun movesAndComesBack() {
        put("Trip/Deep/x.txt"); val trip = File(home, "Trip"); val to = File(home, "To").apply { mkdir() }
        val done = Files.moveTo(listOf(trip), to); assertNull(done.trouble); assertFalse(trip.exists()); assertTrue(File(to, "Trip/Deep/x.txt").exists())
        assertNull(Files.putBack(done.pairs.map { File(it.first) to File(it.second) }).trouble); assertTrue(File(trip, "Deep/x.txt").exists())
        assertEquals("It can’t go inside itself.", Files.moveTo(listOf(trip), File(trip, "Deep")).trouble); assertTrue(File(trip, "Deep/x.txt").exists())
        // Something new is in its place by now, so it stays where it is.
        val again = Files.moveTo(listOf(trip), to); trip.mkdir()
        assertEquals("There is already one with that name.", Files.putBack(again.pairs.map { File(it.first) to File(it.second) }).trouble); assertTrue(File(to, "Trip/Deep/x.txt").exists())
    }
    @Test fun names() {
        for (bad in listOf("", " ", "..", "a/b", "what?", "x".repeat(300))) assertEquals(bad, "That name doesn’t work.", said { Files.named(bad) })
        assertEquals("Praia", Files.named(" Praia "))
        assertEquals("New folder", Files.make(home, "New folder").name); assertEquals("New folder 2", Files.make(home, "New folder").name); assertEquals("New folder 3", Files.make(home, "New folder 2").name)
        assertEquals("Trip", Files.rename(Files.make(home, "trip"), "Trip").name)
    }
    @Test fun findsLikePeopleType() {
        put("Férias/Café à noite.txt"); put("Other/b.txt"); put(".secret/cafe.txt")
        val found = Files.find(home, "cafe NOITE") { false }.single(); assertEquals("Café à noite.txt", found.getString("name")); assertEquals("Férias", found.getString("where"))
        assertEquals(2, Files.list(home).size); assertTrue(Files.list(home).all { it.getBoolean("full") })
    }
    @Test fun reads() {
        assertEquals("olá\nyes\n", Files.lines(put("t.txt", "olá\n\nyes"))); assertNull(Files.lines(put("b.bin").apply { writeBytes(byteArrayOf(-1, -2, 3)) }))
        assertNotNull(Files.lines(put("long.txt", "é".repeat(900) + "x"))); assertNotNull(Files.lines(put("odd.txt", "x" + "é".repeat(900))))
        put("P/one.JPG"); put("P/two.png"); put("P/no.txt"); assertEquals(2, Files.peek(File(home, "P")).getJSONArray("pictures").length())
    }
    @Test fun theBin() {
        var time = 1000L; val room = File(home, "bin"); val notes = File(home, "bin.json"); fun bin() = Bin(notes, { listOf(room) }, { time })
        val a = put("a.txt", "first"); val trip = File(home, "Trip"); put("Trip/x.txt")
        var bin = bin(); assertTrue(bin.empty); bin.take(listOf(a, trip)); assertFalse(a.exists() || trip.exists())
        // It still knows after a restart.
        bin = bin(); assertEquals(listOf("Trip", "a.txt"), bin.list().map { it.getString("name") }); bin.undo(listOf(a, trip)); assertEquals("first", a.readText()); assertTrue(File(trip, "x.txt").exists()); assertTrue(bin.empty)
        // Put back beside what took its place.
        bin.take(listOf(a)); put("a.txt", "second"); val at = File(bin.list().single().getString("path")); assertEquals(File(home, "a 2.txt").path, bin.putBack(listOf(at)).single().second); assertEquals("second", a.readText())
        // For good, but only what is in it.
        assertEquals("It’s gone.", said { bin.erase(listOf(a)) }); assertTrue(a.exists())
        bin.take(listOf(a, trip)); bin.erase(listOf(File(bin.list().last().getString("path")))); assertEquals(1, bin.list().size)
        time += 29L * 86400_000; bin.tidy(); assertEquals(1, bin.list().size); time += 2L * 86400_000; bin.tidy(); assertTrue(bin.empty); assertEquals(listOf(".nomedia"), room.list()!!.toList())
    }
    @Test fun looksFollow() {
        val looks = Looks(File(home, "looks.json")); looks.set("/a/Trip", org.json.JSONObject().put("icon", "cat")); looks.set("/a/Trip/In", org.json.JSONObject().put("icon", "dog")); looks.set("/a/Trips", org.json.JSONObject().put("icon", "star"))
        looks.follow(listOf("/a/Trip" to "/b/Voyage"), false); val again = Looks(File(home, "looks.json"))
        assertNull(again.get("/a/Trip")); assertEquals("dog", again.get("/b/Voyage/In")!!.getString("icon")); assertEquals("star", again.get("/a/Trips")!!.getString("icon"))
        again.follow(listOf("/b/Voyage" to "/c"), true); assertNotNull(again.get("/b/Voyage")); assertNotNull(again.get("/c"))
    }
    @Test fun versions() { assertTrue(Manilla.newer("0.10.0", "0.9.9")); assertFalse(Manilla.newer("0.2.0", "0.2.0")); assertFalse(Manilla.newer("0.1.9", "0.2.0")); assertFalse(Manilla.newer("x", "0.2.0")) }
}
