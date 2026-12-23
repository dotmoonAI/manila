package com.dotmoon.manilla

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.io.File
import java.util.concurrent.TimeUnit
import kotlin.io.path.createTempDirectory

class ThrowTest {
    @Test fun names() {
        assertEquals("a_b_.txt", Throw.safe("a:b?.txt")); assertNull(Throw.safe("..")); assertNull(Throw.safe(" . ")); assertEquals(".._x", Throw.safe("../x"))
    }
    private fun one(path: String, dir: Boolean = false, size: Int = 0) = JSONObject().put("path", path).put("dir", dir).put("size", size).put("time", 1_700_000_000)
    @Test fun allOfItOrNothing() {
        val to = createTempDirectory().toFile(); File(to, "Trip").mkdir()
        val list = listOf(one("Trip", true), one("Trip/Deep", true), one("Trip/empty"), one("Trip/Deep/a.txt", size = 5))
        val catch = Throw.Catch(1, list, to)
        catch.piece("he".toByteArray()); assertFalse(catch.whole()); catch.piece("llo".toByteArray()); assertTrue(catch.whole())
        assertEquals(File(to, "Trip 2"), catch.land()[0].first); catch.drop()
        assertEquals("hello", File(to, "Trip 2/Deep/a.txt").readText()); assertTrue(File(to, "Trip 2/empty").exists())
        Throw.Catch(2, list, to).apply { piece("he".toByteArray()); drop() }
        assertEquals(setOf("Trip", "Trip 2"), to.list()!!.toSet())
        for (bad in listOf("../a", "x/a", "..")) try { Throw.Catch(3, listOf(one(bad, size = 2)), to); fail(bad) } catch (_: Exception) {}
        assertEquals(2, to.list()!!.size)
    }

    /** The whole way, with a computer that calls. tests/other.mjs plays the computer. */
    @Test fun withAComputer() {
        val node = File("../../tests/other.mjs").canonicalFile
        assumeTrue(node.exists() && try { ProcessBuilder("node", "--version").start().waitFor() == 0 } catch (_: Exception) { false })
        val d = createTempDirectory().toFile(); val down = File(d, "Download").apply { mkdir() }
        lateinit var throwing: Throw; val worn = mutableListOf<String>()
        val told = java.util.Collections.synchronizedList(mutableListOf<JSONObject>())
        throwing = Throw(File(d, "throw"), { down }, { JSONObject().put("icon", "cat") }, { path, look -> worn += File(path).name + look.optString("icon") }, { it.forEach(Files::erase) }) { said ->
            told += said
            if (said.optString("do") == "line" && !said.isNull("see") && !said.getBoolean("said")) kotlin.concurrent.thread { throwing.same(true) }
        }
        val port = throwing.open(0); assertTrue(port > 0)
        throwing.meet(true)
        val big = File(d, "big").apply { writeBytes(ByteArray(3_000_001) { (it * 7).toByte() }) }; val trip = File(d, "Trip").apply { mkdir() }; File(trip, "note.txt").writeText("hi")
        val code = """
            import { computer } from ${JSONObject.quote(node.toURI().toString())}; import { createHash } from 'node:crypto';
            const wait = async (ask, what) => { for (let i = 0; i < 400; i++) { if (ask()) return; await new Promise(r => setTimeout(r, 20)); } throw new Error('never: ' + what); };
            const friends = new Map(), me = 'the-computer'; let line = computer($port, { me, friends }); await line.ready; console.log('sure');
            line.throw(1, [{ path: 'Pics', dir: true, look: { icon: 'heart' } }, { path: 'Pics/In', dir: true, look: { icon: 'moon' } }, { path: 'Pics/a:b.txt', bytes: Buffer.from('hello') }, { path: 'big.bin', bytes: Buffer.alloc(2000003, 5) }]);
            await wait(() => line.said.some(s => s.do === 'caught' && s.id === 1), 'caught'); console.log('caught');
            await wait(() => line.caught.length === 2, 'two throws'); console.log(line.caught.map(c => c.list.map(e => e.path + (e.look?.icon ?? '')).sort().join() + ' ' + c.files.filter(Boolean).map(f => f.length).join()).join(' | '));
            console.log(createHash('sha256').update(line.caught[0].files[0]).digest('hex'));
            // Only now, or the hidden folder of this one is there while the first one is being looked at.
            line.throw(2, [{ path: 'half.bin', bytes: Buffer.alloc(900000, 5) }], null, false); line.say({ do: 'stop', id: 2 });
            line.say({ do: 'back', id: 1 }); await wait(() => line.said.some(s => s.do === 'returned'), 'returned'); line.end();
            // Next time they know each other, without anybody saying yes.
            line = computer($port, { me, friends, meet: false, yes: () => { throw new Error('asked again'); } }); await line.ready; console.log('again'); line.end();
            line = computer($port, { me: 'somebody', meet: true }); await line.ready.then(() => console.log('LET IN'), () => console.log('kept out'));
            // Somebody who only says it is the computer.
            line = computer($port, { me, friends: new Map([...friends].map(([k]) => [k, Buffer.alloc(32)])) }); await line.ready.then(() => console.log('LET IN'), () => console.log('kept out')); process.exit(0);
        """.trimIndent()
        val run = ProcessBuilder("node", "--input-type=module", "-e", code).redirectErrorStream(true).start()
        val end = System.nanoTime() + 20_000_000_000; while (told.none { it.optString("do") == "caught" } && System.nanoTime() < end && run.isAlive) Thread.sleep(20)
        val landed = down.list()!!.toSet(); val inside = File(down, "Pics/a_b.txt").takeIf { it.exists() }?.readText()
        throwing.throwTo(listOf(big), null); throwing.throwTo(listOf(trip), JSONObject().put("x", .5))
        assertTrue(run.waitFor(30, TimeUnit.SECONDS)); val said = run.inputStream.reader().readText().trim().lines()
        val print = java.security.MessageDigest.getInstance("SHA-256").digest(big.readBytes()).joinToString("") { "%02x".format(it) }
        assertEquals(listOf("sure", "caught", "big 3000001 | Trip/note.txt,Tripcat 2", print, "again", "kept out", "kept out"), said)
        assertEquals(setOf("Pics", "big.bin"), landed); assertEquals("hello", inside); assertEquals(listOf("Picsheart", "Inmoon"), worn)
        // It was taken back, and the half one left nothing.
        assertEquals(0, down.list()!!.size)
        throwing.shut()
    }
}
